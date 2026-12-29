import { createHash, randomBytes, randomInt } from "node:crypto";
import { realpath } from "node:fs/promises";
import { resolve, sep } from "node:path";
import type { ServerWebSocket } from "bun";
import { advanceClock, applyCommand, createGame, parseCommand, projectView, retryGame } from "../game";
import { missionCatalog } from "../game/mission-catalog";
import type { GameState } from "../game";
import { log } from "./log";
import type { ApiError, RoomView, SessionView, Visibility } from "./protocol";
import { RateLimit, clientKey } from "./rate-limit";
import type { Batch, SavedState, Store } from "./store";
import { WriteBehind } from "./write-behind";

interface Session {
  /** Hash of the cookie token, so neither memory dumps nor the database reveal usable credentials. */
  key: string;
  id: string; name: string; roomId: string | null; touched: number; sockets: Set<ServerWebSocket<Session>>;
  /** When the last socket closed; null if none has ever opened. */
  offlineSince: number | null;
  /** When the cookie and stored activity time were last extended. */
  renewed: number;
}
interface Room { id: string; hostId: string; visibility: Visibility; mission: number; seats: Session[]; revision: number; attempt: number; game: GameState | null; previous: GameState | null; touched: number }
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
  /** Origin browsers see. Required behind a TLS proxy, where request URLs are plain HTTP. */
  publicOrigin?: string;
  /** Bundle the browser client once instead of on every request. */
  cacheClient?: boolean;
  /** Without a store, sessions and rooms live only in memory. */
  store?: Store;
  /** What the store held at startup. */
  saved?: SavedState;
  rateLimit?: boolean;
  /** Header holding the real client address. Set only behind a proxy that always overwrites it. */
  clientIpHeader?: string;
  /** How long a disconnected host keeps the role while someone else is online. */
  hostGraceMs?: number;
  /** How long shutdown may wait for unsaved changes. */
  drainMs?: number;
}
const renewMs = 60 * 60 * 1000;
const maxSockets = 10;
const opaque = () => randomBytes(32).toString("base64url");
const hash = (token: string) => createHash("sha256").update(token).digest("base64url");
// Omits 0/O and 1/I, which are easily confused when a code is read aloud.
const codeAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const randomCode = () => Array.from({ length: 6 }, () => codeAlphabet[randomInt(codeAlphabet.length)]).join("");
const cryptoDraw = () => randomBytes(4).readUInt32BE() / 4294967296;
const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const fields = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const integer = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const mission = (value: unknown): value is number => integer(value) && missionCatalog.some(entry => entry.id === value);
const visibility = (value: unknown): value is Visibility => value === "public" || value === "private";
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
// Invisible characters can disguise or scramble a name; the zero-width joiner (U+200D) stays because emoji need it.
const validName = (name: string) => name.length <= 32 && /[\p{L}\p{N}\p{P}\p{S}]/u.test(name) && !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(name.replaceAll("\u200d", ""));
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
  const hostTimers = new Map<Room, () => void>();
  let stopped = false;
  const writes = options.store && new WriteBehind(options.store, collect);
  function collect(sessionKeys: Set<string>, roomIds: Set<string>): Batch {
    const batch: Batch = { sessions: [], rooms: [], deletedSessions: [], deletedRooms: [] };
    for (const key of sessionKeys) {
      const session = sessions.get(key);
      if (session) batch.sessions.push({ key, id: session.id, name: session.name, roomId: session.roomId, touched: session.touched });
      else batch.deletedSessions.push(key);
    }
    for (const id of roomIds) {
      const room = rooms.get(id);
      if (room) batch.rooms.push({ ...room, seats: room.seats.map(seat => seat.key), savedAt: now() });
      else batch.deletedRooms.push(id);
    }
    return batch;
  }
  function removeRoom(room: Room) {
    cancelTimer(room);
    cancelHostTimer(room);
    rooms.delete(room.id);
    writes?.room(room.id);
    for (const seat of room.seats) {
      seat.roomId = null;
      seat.touched = now();
      writes?.session(seat.key);
    }
  }
  function removeSeat(room: Room, seat: Session, kicked: boolean) {
    // Every mission needs all of its dealt hands, so losing a seat ends the attempt.
    room.game = null;
    // Membership changed: any old retry roster is no longer usable.
    room.previous = null;
    room.seats = room.seats.filter(other => other !== seat);
    seat.roomId = null;
    writes?.session(seat.key);
    const message = JSON.stringify({ type: "left", roomId: room.id, kicked });
    for (const socket of seat.sockets) socket.send(message);
    if (!room.seats.length) removeRoom(room);
    else if (room.hostId === seat.id) room.hostId = (room.seats.find(other => other.sockets.size) ?? room.seats[0]!).id;
  }
  /** At capacity, abandoned records make way for new players instead of locking them out until they expire. */
  function evictSession(): boolean {
    const idle = [...sessions.values()].filter(session => !session.roomId && !session.sockets.size);
    if (!idle.length) return false;
    const oldest = idle.reduce((left, right) => right.touched < left.touched ? right : left);
    sessions.delete(oldest.key);
    writes?.session(oldest.key);
    return true;
  }
  function evictLobby(): boolean {
    const idle = [...rooms.values()].filter(room => !room.game && room.seats.every(seat => !seat.sockets.size));
    if (!idle.length) return false;
    removeRoom(idle.reduce((left, right) => right.touched < left.touched ? right : left));
    return true;
  }
  function cancelHostTimer(room: Room) {
    hostTimers.get(room)?.();
    hostTimers.delete(room);
  }
  function checkHost(room: Room) {
    cancelHostTimer(room);
    const host = room.seats.find(seat => seat.id === room.hostId);
    const successor = room.seats.find(seat => seat.sockets.size);
    if (stopped || !host || host.sockets.size || host.offlineSince === null || !successor) return;
    const remaining = host.offlineSince + (options.hostGraceMs ?? 60_000) - now();
    if (remaining <= 0) room.hostId = successor.id;
    else hostTimers.set(room, schedule(() => {
      hostTimers.delete(room);
      if (!stopped && rooms.get(room.id) === room) changed(room);
    }, remaining));
  }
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
      id: room.id, hostId: room.hostId, visibility: room.visibility, seatId: session.id, mission: room.mission,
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
    checkHost(room);
    armTimer(room);
    writes?.room(room.id);
    broadcast(room);
  }
  function snapshot(session: Session): SessionView {
    const room = session.roomId ? rooms.get(session.roomId) : undefined;
    if (room) advanceRoom(room);
    return { name: session.name, room: room ? view(room, session) : null };
  }
  function sweep() {
    const cutoff = now() - idleMs;
    for (const room of rooms.values()) {
      if (room.touched <= cutoff && room.seats.every(seat => seat.sockets.size === 0)) {
        removeRoom(room);
      }
    }
    for (const [key, session] of sessions) {
      if (!session.roomId && !session.sockets.size && session.touched <= cutoff) {
        sessions.delete(key);
        writes?.session(key);
      }
    }
  }
  async function buildClient() {
    const entrypoint = resolve(webRoot, "app.ts");
    if (!await Bun.file(entrypoint).exists()) return null;
    const result = await Bun.build({ entrypoints: [entrypoint], target: "browser", minify: options.cacheClient, throw: false });
    if (!result.success) { console.error(result.logs); return "failed"; }
    const source = await result.outputs[0]!.text();
    return { source, etag: `"${Bun.hash(source).toString(36)}"` };
  }
  let cachedClient: ReturnType<typeof buildClient> | undefined;
  const client = () => options.cacheClient ? cachedClient ??= buildClient() : buildClient();
  async function staticFile(path: string, root: string, visual: boolean) {
    if (path.split("/").some(part => part === ".." || part.startsWith("."))) return failure("not-found", 404);
    const extension = path.split(".").pop()?.toLowerCase();
    if (!(visual ? ["svg", "webp", "png", "jpg", "jpeg", "css"] : ["html", "js", "css"]).includes(extension ?? "")) return failure("not-found", 404);
    const target = resolve(root, path);
    const canonical = await realpath(target).catch(() => null);
    if (!canonical || !canonical.startsWith(root + sep)) return failure("not-found", 404);
    return new Response(Bun.file(canonical), { headers: { "X-Content-Type-Options": "nosniff", "Cache-Control": visual ? "public, max-age=3600" : "no-cache" } });
  }
  function restore({ sessions: savedSessions, rooms: savedRooms }: SavedState) {
    const time = now();
    for (const { roomId, ...session } of savedSessions) {
      sessions.set(session.key, { ...session, roomId: null, sockets: new Set(), offlineSince: time, renewed: session.touched });
      // Written again so a seat whose room could not be restored does not stay marked as taken.
      if (roomId && !savedRooms.some(room => room.id === roomId)) writes?.session(session.key);
    }
    for (const { seats: keys, savedAt, ...saved } of savedRooms) {
      const seats = keys.flatMap(key => sessions.get(key) ?? []);
      if (!seats.length || seats.length !== keys.length) {
        log("error", "room-not-restored", { seats: keys.length, found: seats.length });
        writes?.room(saved.id);
        for (const seat of seats) writes?.session(seat.key);
        continue;
      }
      if (saved.game?.timer) {
        // Teams should not lose a timed mission to our downtime.
        const { deadline, jumpAt } = saved.game.timer;
        const paused = Math.max(0, time - savedAt);
        saved.game.timer = { deadline: deadline + paused, ...(jumpAt === undefined ? {} : { jumpAt: jumpAt + paused }) };
      }
      // After a crash browsers may hold revisions newer than the last save, and they ignore older ones.
      const room: Room = { ...saved, seats, revision: saved.revision + 1000 };
      rooms.set(room.id, room);
      for (const seat of seats) seat.roomId = room.id;
      armTimer(room);
      writes?.room(room.id);
    }
  }
  if (options.saved) restore(options.saved);
  const limiter = (burst: number, refillMs: number) => new RateLimit(burst, refillMs, now);
  const limits = {
    api: limiter(200, 50),
    session: limiter(20, 60_000),
    room: limiter(10, 60_000),
    join: limiter(20, 6_000),
  };
  function limited(limit: keyof typeof limits, client: string) {
    return !!options.rateLimit && !limits[limit].take(client);
  }
  function tooMany() {
    const response = failure("rate-limited", 429);
    response.headers.set("Retry-After", "30");
    return response;
  }
  const secure = (options.publicOrigin ?? "").startsWith("https:");
  function setSecurityHeaders(headers: Headers, origin: string) {
    headers.set("Content-Security-Policy", [
      "default-src 'none'", "script-src 'self'", "style-src 'self'", "style-src-attr 'unsafe-inline'", "img-src 'self'",
      // Older Safari versions do not let 'self' cover WebSockets.
      `connect-src 'self' ${origin.replace(/^http/, "ws")}`,
      "form-action 'self'", "base-uri 'none'", "frame-ancestors 'none'",
    ].join("; "));
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("X-Frame-Options", "DENY");
    // Invite links carry the room code in their query string.
    headers.set("Referrer-Policy", "same-origin");
    if (secure) headers.set("Strict-Transport-Security", "max-age=31536000");
  }
  const seatCookie = (token: string) => `bb_seat=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400${secure ? "; Secure" : ""}`;
  const server = Bun.serve<Session>({
    port: options.port ?? 3000,
    hostname: options.hostname ?? "127.0.0.1",
    maxRequestBodySize: 16 * 1024,
    async fetch(request, server) {
      let response: Response | undefined;
      const outgoing = new Headers();
      try { response = await handle(request, server, outgoing); }
      catch (error) {
        log("error", "request-failed", { method: request.method, error });
        response = json({ error: "internal" } satisfies ApiError, 500);
      }
      if (response) {
        setSecurityHeaders(response.headers, options.publicOrigin ?? new URL(request.url).origin);
        const { headers } = response;
        outgoing.forEach((value, name) => headers.append(name, value));
      }
      return response;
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
        if (!socket.data.sockets.size) socket.data.offlineSince = now();
        const room = socket.data.roomId ? rooms.get(socket.data.roomId) : undefined;
        if (room) { advanceRoom(room); changed(room); }
      },
    },
  });
  async function handle(request: Request, server: Bun.Server<Session>, outgoing: Headers): Promise<Response | undefined> {
    const url = new URL(request.url);
    const path = url.pathname;
    // Before the health check, whose regular requests keep expiry running while nobody plays.
    sweep();
    if (path === "/healthz") {
      // A server that cannot serve the client must fail its deployment check.
      const built = await client();
      return built === "failed" ? new Response("client build failed", { status: 503 }) : new Response("ok");
    }
    const publicOrigin = options.publicOrigin ?? url.origin;
    // Allow links from other sites to open the page, not cross-site API calls or WebSockets.
    const pageNavigation = (path === "/" || path === "/privacy.html") && request.method === "GET"
      && request.headers.get("sec-fetch-mode") === "navigate" && request.headers.get("sec-fetch-dest") === "document";
    const origin = request.headers.get("origin");
    if ((origin && origin !== publicOrigin) || (request.headers.get("sec-fetch-site") === "cross-site" && !pageNavigation)) return failure("unauthorized", 403);
    let token = request.headers.get("cookie")?.split(";").map(item => item.trim()).find(item => item.startsWith("bb_seat="))?.slice(8);
    const address = (options.clientIpHeader && request.headers.get(options.clientIpHeader)) || server.requestIP(request)?.address || "unknown";
    const visitor = clientKey(address);
    if (path.startsWith("/api/")) {
      if (stopped) return failure("capacity", 503);
      if (limited("api", visitor)) return tooMany();
    }
    let session = token ? sessions.get(hash(token)) : undefined;
    if (session) session.touched = now();
    if (path === "/api/events" && request.method === "GET") {
      if (!session) return failure("unauthorized", 401);
      if (session.sockets.size >= maxSockets) return tooMany();
      return server.upgrade(request, { data: session }) ? undefined : failure("invalid-request");
    }
    if (path.startsWith("/api/")) {
      let body: unknown;
      if (request.method === "POST") {
        if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return failure("invalid-request");
        try { body = await request.json(); } catch { return failure("invalid-request"); }
      }
      // Body parsing yields: the server may have stopped or evicted this session meanwhile.
      if (stopped) return failure("capacity", 503);
      if (session && sessions.get(session.key) !== session) session = undefined;
      if (session && now() - session.renewed >= renewMs) {
        session.renewed = now();
        writes?.session(session.key);
        outgoing.set("Set-Cookie", seatCookie(token!));
      }
      // Use the clock at transaction entry, not request arrival.
      const time = now();
      if (path === "/api/session" && request.method === "POST") {
        if (!record(body) || !fields(body, ["name"]) || typeof body.name !== "string" || !validName(body.name.trim())) return failure("invalid-request");
        if (!session) {
          if (limited("session", visitor)) return tooMany();
          if (sessions.size >= 1000 && !evictSession()) return failure("capacity", 503);
          token = opaque();
          session = { key: hash(token), id: opaque(), name: body.name.trim(), roomId: null, touched: now(), sockets: new Set(), offlineSince: null, renewed: now() };
          sessions.set(session.key, session);
        } else {
          const currentRoom = session.roomId ? rooms.get(session.roomId) : undefined;
          if (currentRoom) advanceRoom(currentRoom, time);
          session.name = body.name.trim();
          if (currentRoom) changed(currentRoom);
        }
        session.renewed = now();
        writes?.session(session.key);
        outgoing.set("Set-Cookie", seatCookie(token!));
        return json(snapshot(session));
      }
      if (!session) return failure("unauthorized", 401);
      if (path === "/api/session" && request.method === "GET") return json(snapshot(session));
      if (path === "/api/rooms" && request.method === "GET") return json([...rooms.values()].filter(room => room.visibility === "public" && !room.game && room.seats.length < 5).map(room => ({ id: room.id, hostName: room.seats.find(seat => seat.id === room.hostId)!.name, mission: room.mission, seats: room.seats.length, capacity: 5 })));
      if (path === "/api/rooms" && request.method === "POST") {
        if (!record(body) || !fields(body, ["visibility"]) || !visibility(body.visibility)) return failure("invalid-request");
        if (session.roomId) return failure("conflict", 409);
        if (limited("room", visitor)) return tooMany();
        if (rooms.size >= 100 && !evictLobby()) return failure("capacity", 503);
        let id = randomCode();
        while (rooms.has(id)) id = randomCode();
        const room: Room = { id, hostId: session.id, visibility: body.visibility, mission: 1, seats: [session], revision: 0, attempt: 0, game: null, previous: null, touched: now() };
        rooms.set(room.id, room); session.roomId = room.id;
        writes?.session(session.key);
        writes?.room(room.id);
        broadcast(room);
        return json(snapshot(session), 201);
      }
      const match = /^\/api\/rooms\/([A-Za-z0-9_-]+)\/(join|action)$/.exec(path);
      if (!match || request.method !== "POST") return failure("not-found", 404);
      if (match[2] === "join" && limited("join", visitor)) return tooMany();
      const room = rooms.get(match[1]!.toUpperCase());
      if (!room) return failure("not-found", 404);
      if (match[2] === "join") {
        if (!record(body) || !fields(body, [])) return failure("invalid-request");
        if (session.roomId || room.game || room.seats.length >= 5) return failure("conflict", 409);
        room.seats.push(session); session.roomId = room.id;
        writes?.session(session.key);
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
      } else if (action.type === "visibility") {
        if (!fields(action, ["type", "visibility"]) || !visibility(action.visibility)) return failure("invalid-request");
        if (!host || room.game) return failure("conflict", 409);
        room.visibility = action.visibility;
      } else if (action.type === "kick") {
        if (!fields(action, ["type", "seatId"]) || typeof action.seatId !== "string") return failure("invalid-request");
        const seat = room.seats.find(seat => seat.id === action.seatId);
        if (!host || !seat || seat === session) return failure("conflict", 409);
        removeSeat(room, seat, true);
      } else {
        if (!fields(action, ["type"])) return failure("invalid-request");
        if (action.type === "leave") removeSeat(room, session, false);
        else if (action.type === "start" || action.type === "retry") {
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
      const built = await client();
      if (!built) return failure("not-found", 404);
      if (built === "failed") return new Response("Client build failed", { status: 500 });
      const headers = { "Content-Type": "text/javascript", "Cache-Control": "no-cache", ETag: built.etag };
      // Compressing proxies weaken the validator to W/"…".
      if (request.headers.get("if-none-match")?.replace(/^W\//, "") === built.etag) return new Response(null, { status: 304, headers });
      return new Response(built.source, { headers });
    }
    return staticFile(decoded === "/" ? "index.html" : decoded.slice(1), webRoot, false);
  }
  const stop = server.stop.bind(server);
  server.stop = async (closeActiveConnections?: boolean) => {
    stopped = true;
    // Timed rooms resume from their save time, so save them now rather than at their last move.
    for (const room of timers.keys()) { writes?.room(room.id); cancelTimer(room); }
    for (const room of hostTimers.keys()) cancelHostTimer(room);
    await stop(closeActiveConnections);
    if (writes && !await writes.drain(options.drainMs ?? 10_000)) log("error", "shutdown-with-unsaved-changes");
  };
  return server;
}
