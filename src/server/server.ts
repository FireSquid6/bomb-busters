import { randomBytes } from "node:crypto";
import { realpath } from "node:fs/promises";
import { resolve, sep } from "node:path";
import type { ServerWebSocket } from "bun";
import { advanceClock, applyCommand, createGame, parseCommand, projectView, retryGame } from "../game";
import { missionCatalog } from "../game/mission-catalog";
import type { GameState } from "../game";
import type { ApiError, RoomView, SessionView } from "./protocol";

interface Session { token: string; id: string; name: string; roomId: string | null; touched: number; sockets: Set<ServerWebSocket<Session>> }
interface Room { id: string; hostId: string; mission: number; seats: Session[]; revision: number; attempt: number; game: GameState | null; previous: GameState | null; touched: number }
interface Options {
  port?: number;
  hostname?: string;
  /** Trusted test seam only. Never expose through HTTP. */
  random?: () => number;
  now?: () => number;
  /** Schedule once; return a cancellation function. Uses the same clock as now. */
  schedule?: (callback: () => void, delay: number) => () => void;
  idleMs?: number;
  webRoot?: string;
}
const opaque = () => randomBytes(32).toString("base64url");
const cryptoDraw = () => randomBytes(4).readUInt32BE() / 4294967296;
const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const fields = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const integer = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const mission = (value: unknown): value is number => integer(value) && missionCatalog.some(entry => entry.id === value);
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
const failure = (error: ApiError["error"], status = 400) => json({ error }, status);

export function startServer(options: Options = {}) {
  const sessions = new Map<string, Session>();
  const rooms = new Map<string, Room>();
  const now = options.now ?? Date.now;
  const draw = options.random ?? cryptoDraw;
  const schedule = options.schedule ?? ((callback, delay) => {
    const timer = setTimeout(callback, delay);
    timer.unref();
    return () => clearTimeout(timer);
  });
  const timers = new Map<Room, { due: number; cancel: () => void }>();
  let stopped = false;
  function cancelTimer(room: Room) {
    timers.get(room)?.cancel();
    timers.delete(room);
  }
  function armTimer(room: Room) {
    const timer = room.game?.phase === "playing" ? room.game.timer : undefined;
    const due = timer?.jumpAt ?? timer?.deadline;
    if (!stopped && rooms.get(room.id) === room && due !== undefined) {
      if (timers.get(room)?.due === due) return;
      cancelTimer(room);
      const scheduled = { due, cancel: () => {} };
      timers.set(room, scheduled);
      scheduled.cancel = schedule(() => {
        if (stopped || timers.get(room) !== scheduled || rooms.get(room.id) !== room) return;
        timers.delete(room);
        advanceRoom(room);
        armTimer(room);
      }, Math.max(0, due - now()));
    } else cancelTimer(room);
  }
  function advanceRoom(room: Room, time = now()) {
    if (!room.game) return;
    const state = advanceClock(room.game, time);
    if (state !== room.game) {
      room.game = state;
      changed(room);
    }
  }
  const idleMs = options.idleMs ?? 24 * 60 * 60 * 1000;
  const webRoot = resolve(options.webRoot ?? "src/client");
  const assets = resolve("handoff/public/assets");
  function view(room: Room, session: Session): RoomView {
    return {
      id: room.id, hostId: room.hostId, seatId: session.id, mission: room.mission,
      revision: room.revision, attempt: room.attempt,
      seats: room.seats.map(seat => ({ id: seat.id, name: seat.name, connected: seat.sockets.size > 0 })),
      game: room.game ? projectView(room.game, session.id, now()) : null,
    };
  }
  function broadcast(room: Room) {
    for (const seat of room.seats) {
      const message = JSON.stringify({ type: "room", room: view(room, seat) });
      for (const socket of seat.sockets) socket.send(message);
    }
  }
  function changed(room: Room) {
    room.revision++;
    room.touched = now();
    armTimer(room);
    broadcast(room);
  }
  function snapshot(session: Session): SessionView {
    const room = session.roomId ? rooms.get(session.roomId) : undefined;
    if (room) advanceRoom(room);
    return { name: session.name, room: room ? view(room, session) : null };
  }
  function sweep() {
    const cutoff = now() - idleMs;
    for (const [id, room] of rooms) {
      if (room.touched <= cutoff && room.seats.every(seat => seat.sockets.size === 0)) {
        cancelTimer(room);
        rooms.delete(id);
        for (const seat of room.seats) { seat.roomId = null; seat.touched = now(); }
      }
    }
    for (const [token, session] of sessions) {
      if (!session.roomId && !session.sockets.size && session.touched <= cutoff) sessions.delete(token);
    }
  }
  async function staticFile(path: string, root: string, visual: boolean) {
    if (path.split("/").some(part => part === ".." || part.startsWith("."))) return failure("not-found", 404);
    const extension = path.split(".").pop()?.toLowerCase();
    if (!(visual ? ["svg", "webp", "png", "jpg", "jpeg", "css"] : ["html", "js", "css"]).includes(extension ?? "")) return failure("not-found", 404);
    const target = resolve(root, path);
    const canonical = await realpath(target).catch(() => null);
    if (!canonical || !canonical.startsWith(root + sep)) return failure("not-found", 404);
    return new Response(Bun.file(canonical), { headers: { "X-Content-Type-Options": "nosniff" } });
  }
  const server = Bun.serve<Session>({
    port: options.port ?? 3000,
    hostname: options.hostname ?? "127.0.0.1",
    maxRequestBodySize: 16 * 1024,
    async fetch(request, server) {
      sweep();
      const url = new URL(request.url);
      const path = url.pathname;
      // Allow opening a public invite page from another site, not cross-site API calls or WebSockets.
      const inviteNavigation = path === "/" && request.method === "GET" && url.searchParams.has("room")
        && request.headers.get("sec-fetch-mode") === "navigate" && request.headers.get("sec-fetch-dest") === "document";
      const origin = request.headers.get("origin");
      if ((origin && origin !== url.origin) || (request.headers.get("sec-fetch-site") === "cross-site" && !inviteNavigation)) return failure("unauthorized", 403);
      const token = request.headers.get("cookie")?.split(";").map(item => item.trim()).find(item => item.startsWith("bb_seat="))?.slice(8);
      let session = token ? sessions.get(token) : undefined;
      if (session) session.touched = now();
      if (path === "/api/events" && request.method === "GET") {
        if (!session) return failure("unauthorized", 401);
        return server.upgrade(request, { data: session }) ? undefined : failure("invalid-request");
      }
      if (path.startsWith("/api/")) {
        let body: unknown;
        if (request.method === "POST") {
          if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return failure("invalid-request");
          try { body = await request.json(); } catch { return failure("invalid-request"); }
        }
        // Body parsing yields: use the clock at transaction entry, not request arrival.
        const time = now();
        if (path === "/api/session" && request.method === "POST") {
          if (!record(body) || !fields(body, ["name"]) || typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 32 || /[\x00-\x1f\x7f]/.test(body.name)) return failure("invalid-request");
          if (!session) {
            if (sessions.size >= 1000) return failure("capacity", 503);
            session = { token: opaque(), id: opaque(), name: body.name.trim(), roomId: null, touched: now(), sockets: new Set() };
            sessions.set(session.token, session);
          } else {
            const currentRoom = session.roomId ? rooms.get(session.roomId) : undefined;
            if (currentRoom) advanceRoom(currentRoom, time);
            session.name = body.name.trim();
            if (currentRoom) changed(currentRoom);
          }
          const response = json(snapshot(session));
          response.headers.set("Set-Cookie", `bb_seat=${session.token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400${url.protocol === "https:" ? "; Secure" : ""}`);
          return response;
        }
        if (!session) return failure("unauthorized", 401);
        if (path === "/api/session" && request.method === "GET") return json(snapshot(session));
        if (path === "/api/rooms" && request.method === "GET") return json([...rooms.values()].filter(room => !room.game && room.seats.length < 5).map(room => ({ id: room.id, hostName: room.seats.find(seat => seat.id === room.hostId)!.name, mission: room.mission, seats: room.seats.length, capacity: 5 })));
        if (path === "/api/rooms" && request.method === "POST") {
          if (!record(body) || !fields(body, [])) return failure("invalid-request");
          if (session.roomId) return failure("conflict", 409);
          if (rooms.size >= 100) return failure("capacity", 503);
          const room: Room = { id: opaque(), hostId: session.id, mission: 1, seats: [session], revision: 0, attempt: 0, game: null, previous: null, touched: now() };
          rooms.set(room.id, room); session.roomId = room.id;
          broadcast(room);
          return json(snapshot(session), 201);
        }
        const match = /^\/api\/rooms\/([A-Za-z0-9_-]+)\/(join|action)$/.exec(path);
        if (!match || request.method !== "POST") return failure("not-found", 404);
        const room = rooms.get(match[1]!);
        if (!room) return failure("not-found", 404);
        if (match[2] === "join") {
          if (!record(body) || !fields(body, [])) return failure("invalid-request");
          if (session.roomId || room.game || room.seats.length >= 5) return failure("conflict", 409);
          room.seats.push(session); session.roomId = room.id;
          // Membership changed: any old retry roster is no longer usable.
          room.previous = null;
          changed(room);
          return json(snapshot(session));
        }
        if (session.roomId !== room.id || !room.seats.includes(session)) return failure("unauthorized", 403);
        advanceRoom(room, time);
        if (!record(body) || !fields(body, ["revision", "attempt", "action"]) || !integer(body.revision) || !integer(body.attempt) || !record(body.action)) return failure("invalid-request");
        if (body.revision !== room.revision || body.attempt !== room.attempt) return failure("conflict", 409);
        const action = body.action;
        const host = session.id === room.hostId;
        if (action.type === "command") {
          if (!fields(action, ["type", "command"]) || !parseCommand(action.command)) return failure("invalid-request");
          if (!room.game) return failure("conflict", 409);
          const result = applyCommand(room.game, session.id, action.command, room.game.revision, time, draw);
          if (!result.ok) return failure("invalid-request");
          room.game = result.state;
        } else if (action.type === "mission") {
          if (!fields(action, ["type", "mission"]) || !mission(action.mission)) return failure("invalid-request");
          if (!host || room.game) return failure("conflict", 409);
          room.mission = action.mission;
        } else {
          if (!fields(action, ["type"])) return failure("invalid-request");
          if (action.type === "leave") {
            if (room.game) return failure("conflict", 409);
            room.seats = room.seats.filter(seat => seat !== session); session.roomId = null;
            room.previous = null;
            if (!room.seats.length) { cancelTimer(room); rooms.delete(room.id); }
            else if (host) room.hostId = room.seats[0]!.id;
          } else if (action.type === "start" || action.type === "retry") {
            if (!host || room.seats.length < 2 || (action.type === "start" ? !!room.game : !room.game || !["won", "lost"].includes(room.game.phase))) return failure("conflict", 409);
            const previous = room.game ?? room.previous;
            room.game = previous ? retryGame(previous, draw, room.mission, time) : createGame({ mission: room.mission, playerIds: room.seats.map(seat => seat.id), random: draw, now: time });
            room.previous = null; room.attempt++;
          } else if (action.type === "reset") {
            if (!host || !room.game) return failure("conflict", 409);
            room.previous = room.game; room.game = null;
          } else return failure("invalid-request");
        }
        changed(room);
        return json(snapshot(session));
      }
      if (request.method !== "GET" && request.method !== "HEAD") return failure("not-found", 404);
      let decoded: string;
      try { decoded = decodeURIComponent(path); } catch { return failure("not-found", 404); }
      if (decoded.startsWith("/assets/")) return staticFile(decoded.slice(8), assets, true);
      if (decoded === "/app.js") {
        const entrypoint = resolve(webRoot, "app.ts");
        if (!await Bun.file(entrypoint).exists()) return failure("not-found", 404);
        const result = await Bun.build({ entrypoints: [entrypoint], target: "browser" });
        if (!result.success) { console.error(result.logs); return new Response("Client build failed", { status: 500 }); }
        return new Response(result.outputs[0], { headers: { "Content-Type": "text/javascript", "Cache-Control": "no-store" } });
      }
      return staticFile(decoded === "/" ? "index.html" : decoded.slice(1), webRoot, false);
    },
    websocket: {
      maxPayloadLength: 1024,
      open(socket) {
        socket.data.sockets.add(socket);
        const room = socket.data.roomId ? rooms.get(socket.data.roomId) : undefined;
        if (room) { advanceRoom(room); changed(room); }
      },
      message(socket) { socket.close(1008, "Subscriptions only; use HTTP actions"); },
      close(socket) {
        socket.data.sockets.delete(socket);
        socket.data.touched = now();
        const room = socket.data.roomId ? rooms.get(socket.data.roomId) : undefined;
        if (room) { advanceRoom(room); changed(room); }
      },
    },
  });
  const stop = server.stop.bind(server);
  server.stop = (closeActiveConnections?: boolean) => {
    stopped = true;
    for (const room of timers.keys()) cancelTimer(room);
    return stop(closeActiveConnections);
  };
  return server;
}
