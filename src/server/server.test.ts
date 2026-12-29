import { afterEach, describe, expect, test } from "bun:test";
import { seededRandom } from "../game";
import { missionCatalog } from "../game/mission-catalog";
import type { RoomView, SessionView, ServerEvent } from "./protocol";
import { startServer } from "./server";

const servers: ReturnType<typeof startServer>[] = [];
const sockets: WebSocket[] = [];
afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.close();
  for (const server of servers.splice(0)) await server.stop(true);
});
function setup(options: Parameters<typeof startServer>[0] = {}) {
  const server = startServer({ port: 0, random: seededRandom(140), ...options });
  servers.push(server);
  return server;
}
class Browser {
  cookie = "";
  constructor(readonly server: ReturnType<typeof startServer>) {}
  async request(path: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await fetch(new URL(path, this.server.url), {
      method: body === undefined ? "GET" : "POST",
      headers: { Cookie: this.cookie, ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const cookie = response.headers.get("set-cookie");
    if (cookie) this.cookie = cookie.split(";")[0]!;
    return response;
  }
  async register(name: string) { return this.request("/api/session", { name }); }
  async state() { return await (await this.request("/api/session")).json() as SessionView; }
  async room() { return (await this.state()).room!; }
  async action(action: unknown, room?: RoomView) {
    room ??= await this.room();
    return this.request(`/api/rooms/${room.id}/action`, { revision: room.revision, attempt: room.attempt, action });
  }
}
async function pair(server = setup()) {
  const host = new Browser(server), guest = new Browser(server);
  await host.register("Captain"); await guest.register("Guest");
  expect((await host.request("/api/rooms", { visibility: "public" })).status).toBe(201);
  const room = await host.room();
  expect((await guest.request(`/api/rooms/${room.id}/join`, {})).status).toBe(200);
  return { server, host, guest };
}
function subscription(browser: Browser) {
  const url = new URL("/api/events", browser.server.url); url.protocol = "ws:";
  // lib.dom omits Bun's cookie-header overload used by these isolated clients.
  const BunWebSocket = WebSocket as unknown as new (url: URL, options: Bun.WebSocketOptions) => WebSocket;
  const socket = new BunWebSocket(url, { headers: { Cookie: browser.cookie } });
  sockets.push(socket);
  const queue: ServerEvent[] = [];
  let notify: (() => void) | undefined;
  socket.addEventListener("message", event => { queue.push(JSON.parse(String(event.data))); notify?.(); });
  return {
    socket,
    async next(predicate: (room: RoomView) => boolean = () => true): Promise<RoomView> {
      for (;;) {
        const event = queue.shift();
        if (event) { if (event.type === "room" && predicate(event.room)) return event.room; }
        else await new Promise<void>(resolve => { notify = resolve; });
      }
    },
  };
}

class Clock {
  time = 1_700_000_000_000;
  jobs: { due: number; active: boolean; callback: () => void }[] = [];
  now = () => this.time;
  schedule = (callback: () => void, delay: number) => {
    const job = { due: this.time + delay, active: true, callback };
    this.jobs.push(job);
    return () => { job.active = false; };
  };
  get pending() { return this.jobs.filter(job => job.active); }
  flush() {
    for (let count = 0; count < 100; count++) {
      const job = this.pending.find(job => job.due <= this.time);
      if (!job) return;
      job.active = false;
      job.callback();
    }
    throw new Error("Timer scheduler did not settle");
  }
}

async function startTimed(host: Browser, guest: Browser, mission = 10) {
  expect((await host.action({ type: "mission", mission })).status).toBe(200);
  expect((await host.action({ type: "start" })).status).toBe(200);
  await completeClues(host, guest);
  return host.room();
}
async function completeClues(host: Browser, guest: Browser) {
  for (let count = 0; count < 2; count++) {
    const views = await Promise.all([host.room(), guest.room()]);
    if (views[0]!.game!.phase !== "initialClues") return;
    const index = views.findIndex(room => room.seatId === room.game!.activePlayerId);
    const room = views[index]!;
    const wire = room.game!.stands.filter(stand => stand.ownerId === room.seatId).flatMap(stand => stand.wires).find(wire => wire.face?.color === "blue")!;
    expect((await [host, guest][index]!.action({ type: "command", command: { type: "clue", wireId: wire.id } }, room)).status).toBe(200);
  }
}

async function finishTraining(host: Browser, guest: Browser) {
  const clients = [host, guest];
  for (let step = 0; step < 100; step++) {
    const views = await Promise.all(clients.map(client => client.room()));
    const game = views[0]!.game!;
    if (game.phase === "won") return;
    const ownerId = game.pending?.ownerId ?? game.activePlayerId;
    const index = views.findIndex(view => view.seatId === ownerId);
    const client = clients[index]!, ownView = views[index]!, ownGame = ownView.game!;
    let command: unknown;
    if (ownGame.pending) command = { type: "choose", wireId: ownGame.pending.options![0] };
    else {
      const own = ownGame.stands.filter(stand => stand.ownerId === ownerId).flatMap(stand => stand.wires).filter(wire => wire.status === "uncut");
      if (ownGame.phase === "initialClues") command = { type: "clue", wireId: own[0]!.id };
      else {
        const key = own[0]!.face!.sortKey / 10;
        const teammateView = views[1 - index]!.game!;
        const target = teammateView.stands.filter(stand => stand.ownerId !== ownerId).flatMap(stand => stand.wires).find(wire => wire.status === "uncut" && wire.face?.sortKey === key * 10);
        command = target ? { type: "dual", keys: [key], targets: [target.id] } : { type: "solo", key };
      }
    }
    expect((await client.action({ type: "command", command }, ownView)).status).toBe(200);
  }
  throw new Error("Training solver exhausted bounded steps");
}

describe("authoritative timers", () => {
  test("catalog missions are selectable and startable", async () => {
    const { host } = await pair();
    for (const entry of missionCatalog) {
      expect((await host.action({ type: "mission", mission: entry.id })).status).toBe(200);
      expect((await host.action({ type: "start" })).status).toBe(200);
      expect((await host.room()).game!.mission).toBe(entry.id);
      expect((await host.action({ type: "reset" })).status).toBe(200);
    }
  });

  test("timeout broadcasts without requests, then retry arms a fresh timer", async () => {
    const clock = new Clock();
    const { host, guest } = await pair(setup(clock));
    const stream = subscription(guest); await stream.next();
    const before = await startTimed(host, guest);
    const timer = before.game!.missionRules!.timer!;
    expect(timer.serverNow).toBe(clock.time);
    expect(clock.pending.map(job => job.due)).toEqual([timer.deadline]);
    clock.time = timer.deadline;
    clock.flush();
    const expired = await stream.next(room => room.game?.phase === "lost");
    expect(expired.game!.outcome).toBe("timeout");
    expect(expired.revision).toBe(before.revision + 1);
    expect(expired.game!.revision).toBe(before.game!.revision + 1);
    expect(clock.pending).toHaveLength(0);
    expect((await host.action({ type: "retry" })).status).toBe(200);
    await completeClues(host, guest);
    const retry = await host.room();
    expect(retry.attempt).toBe(before.attempt + 1);
    expect(retry.game!.captainId).not.toBe(before.game!.captainId);
    expect(retry.game!.missionRules!.timer!.deadline).toBeGreaterThan(timer.deadline);
    expect(clock.pending).toHaveLength(1);
  });

  test("overdue commands and reset reject stale revisions before mutation, even with a queued timer", async () => {
    const clock = new Clock();
    const { host, guest } = await pair(setup(clock));
    const before = await startTimed(host, guest);
    clock.time = before.game!.missionRules!.timer!.deadline;
    // Deliberately do not dispatch the scheduled callback: HTTP must enforce expiry too.
    expect((await host.action({ type: "command", command: { type: "claimTurn" } }, before)).status).toBe(409);
    expect((await host.action({ type: "reset" }, before)).status).toBe(409);
    const expired = await host.room();
    expect(expired.game!.phase).toBe("lost");
    expect(expired.revision).toBe(before.revision + 1);
    expect(clock.pending).toHaveLength(0);
    clock.flush();
    expect(await host.room()).toEqual(expired);
  });

  test("setup and unrelated updates never restart a running timer", async () => {
    const clock = new Clock();
    const { host, guest } = await pair(setup(clock));
    await host.action({ type: "mission", mission: 10 });
    await host.action({ type: "start" });
    const setupJobs = [...clock.pending];
    clock.time += 1000;
    await completeClues(host, guest);
    const before = await host.room();
    const job = clock.pending[0]!;
    expect(job).toBeDefined();
    if (setupJobs.length) expect(clock.pending).toEqual(setupJobs);
    clock.time += 1000;
    await host.register("Renamed Captain");
    await guest.room();
    expect(clock.pending).toEqual([job]);
    const after = await host.room();
    expect(after.game!.missionRules!.timer!.deadline).toBe(before.game!.missionRules!.timer!.deadline);
    expect(after.game!.missionRules!.timer!.serverNow).toBe(clock.time);
  });

  test("mission 19 schedules its jump before expiry and broadcasts both transitions", async () => {
    const clock = new Clock();
    const { host, guest } = await pair(setup(clock));
    const stream = subscription(host); await stream.next();
    const before = await startTimed(host, guest, 19);
    const deadline = before.game!.missionRules!.timer!.deadline;
    const jump = clock.pending[0]!;
    expect(jump.due).toBeLessThan(deadline);
    clock.time = jump.due;
    clock.flush();
    const jumped = await stream.next(room => room.revision > before.revision);
    expect(jumped.game!.phase).toBe("playing");
    const nextDeadline = jumped.game!.missionRules!.timer!.deadline;
    expect(nextDeadline).toBeLessThan(deadline);
    expect(clock.pending.map(job => job.due)).toEqual([nextDeadline]);
    clock.time = nextDeadline;
    clock.flush();
    const expired = await stream.next(room => room.game?.phase === "lost");
    expect(expired.game!.outcome).toBe("timeout");
    expect(clock.pending).toHaveLength(0);
  });

  test("an early scheduler callback rearms without changing the game", async () => {
    const clock = new Clock();
    const { host, guest } = await pair(setup(clock));
    const before = await startTimed(host, guest);
    const early = clock.pending[0]!;
    early.active = false;
    early.callback();
    expect(await host.room()).toEqual(before);
    expect(clock.pending.map(job => job.due)).toEqual([early.due]);
    clock.time = early.due;
    clock.flush();
    expect((await host.room()).game!.phase).toBe("lost");
  });

  test("reset cancels old callbacks, including after a new attempt starts", async () => {
    const clock = new Clock();
    const { host, guest } = await pair(setup(clock));
    await startTimed(host, guest);
    const oldJob = clock.pending[0]!;
    expect((await host.action({ type: "reset" })).status).toBe(200);
    expect(clock.pending).toHaveLength(0);
    oldJob.callback();
    expect((await host.room()).game).toBeNull();
    clock.time += 1000;
    expect((await host.action({ type: "start" })).status).toBe(200);
    await completeClues(host, guest);
    const restarted = await host.room();
    oldJob.callback();
    expect(await host.room()).toEqual(restarted);
    expect(clock.pending).toHaveLength(1);
  });

  test("idle removal and server shutdown cancel scheduled callbacks", async () => {
    const clock = new Clock();
    const { host, guest, server } = await pair(setup({ now: clock.now, schedule: clock.schedule, idleMs: 100 }));
    await startTimed(host, guest);
    const oldJob = clock.pending[0]!;
    clock.time += 100;
    expect((await host.state()).room).toBeNull();
    expect(clock.pending).toHaveLength(0);
    oldJob.callback();
    await host.request("/api/rooms", { visibility: "public" });
    const room = await host.room();
    await guest.request(`/api/rooms/${room.id}/join`, {});
    await startTimed(host, guest);
    expect(clock.pending).toHaveLength(1);
    await server.stop(true);
    expect(clock.pending).toHaveLength(0);
    servers.splice(servers.indexOf(server), 1);
  });
});

describe("authoritative multiplayer", () => {
  test("directory, capacity, host permissions, leave and transfer", async () => {
    const { server, host, guest } = await pair();
    const room = await host.room();
    expect(await (await guest.request("/api/rooms")).json()).toEqual([{ id: room.id, hostName: "Captain", mission: 1, seats: 2, capacity: 5 }]);
    expect((await guest.action({ type: "mission", mission: 8 })).status).toBe(409);
    expect((await host.action({ type: "mission", mission: 8 })).status).toBe(200);
    for (let index = 0; index < 3; index++) {
      const extra = new Browser(server); await extra.register(`Seat ${index}`);
      expect((await extra.request(`/api/rooms/${room.id}/join`, {})).status).toBe(200);
    }
    const sixth = new Browser(server); await sixth.register("Sixth");
    expect((await sixth.request(`/api/rooms/${room.id}/join`, {})).status).toBe(409);
    expect(await (await host.request("/api/rooms")).json()).toEqual([]);
    expect((await host.action({ type: "leave" })).status).toBe(200);
    expect((await host.state()).room).toBeNull();
    expect((await guest.room()).hostId).toBe((await guest.room()).seatId);
    expect((await guest.action({ type: "start" })).status).toBe(200);
    expect((await guest.room()).game!.players.length).toBe(4);
    expect((await sixth.request(`/api/rooms/${room.id}/join`, {})).status).toBe(409);
  });

  test("validation, unauthorized writes, and stale revisions and attempts", async () => {
    const { server, host, guest } = await pair();
    const outsider = new Browser(server); await outsider.register("Outside");
    const old = await host.room();
    expect((await outsider.action({ type: "start" }, old)).status).toBe(403);
    expect((await host.action({ type: "start", seatId: old.seatId })).status).toBe(400);
    expect((await host.action({ type: "mission", mission: Math.max(...missionCatalog.map(entry => entry.id)) + 1 })).status).toBe(400);
    expect((await host.action({ type: "start" })).status).toBe(200);
    expect((await host.action({ type: "reset" }, old)).status).toBe(409);
    const before = await host.room();
    expect((await host.action({ type: "command", command: { type: "clue", wireId: "missing", actorId: old.seatId } })).status).toBe(400);
    expect(await host.room()).toEqual(before);
    expect((await guest.action({ type: "reset" })).status).toBe(409);
    expect((await host.action({ type: "reset" })).status).toBe(200);
    expect((await host.action({ type: "start" })).status).toBe(200);
    const current = await host.room();
    expect(current.attempt).toBe(2);
    expect((await host.action({ type: "command", command: { type: "revealRed" } }, { ...current, attempt: 1 })).status).toBe(409);
    expect((await host.request("/api/rooms", { visibility: "public" }, { Origin: "https://elsewhere.invalid" })).status).toBe(403);
    expect((await new Browser(server).request("/api/session")).status).toBe(401);
    expect((await host.request("/api/session", { name: "  " })).status).toBe(400);
    expect((await host.request("/api/session", { name: "ok", extra: true })).status).toBe(400);
    expect((await host.request("/api/session", { name: "ok" }, { "Content-Type": "text/plain" })).status).toBe(400);
  });

  test("projected sockets, overlapping refresh continuity and disconnected required input", async () => {
    const { host, guest } = await pair();
    const first = subscription(host); await first.next();
    const other = subscription(guest); await other.next(room => room.seats.every(seat => seat.connected));
    await first.next(room => room.seats.every(seat => seat.connected));
    await host.action({ type: "start" });
    const hostRoom = await first.next(room => !!room.game);
    const guestRoom = await other.next(room => !!room.game);
    for (const view of [hostRoom, guestRoom]) {
      expect(view.game!.stands.flatMap(stand => stand.wires.filter(wire => stand.ownerId !== view.seatId && wire.status === "uncut" && wire.face))).toEqual([]);
      expect(view.game!.stands.filter(stand => stand.ownerId === view.seatId).every(stand => stand.wires.every(wire => wire.face))).toBe(true);
      expect(JSON.stringify(view)).not.toContain("sortKey\":null");
    }
    const refresh = new Browser(host.server); refresh.cookie = host.cookie;
    const refreshed = subscription(refresh); await refreshed.next(room => !!room.game);
    first.socket.close();
    const overlap = await other.next(room => room.revision > hostRoom.revision + 1);
    expect(overlap.seats.find(seat => seat.id === hostRoom.seatId)!.connected).toBe(true);
    expect((await refresh.room()).seatId).toBe(hostRoom.seatId);
    const captain = hostRoom.game!.activePlayerId;
    const active = captain === hostRoom.seatId ? refresh : guest;
    const activeStream = captain === hostRoom.seatId ? refreshed : other;
    activeStream.socket.close();
    const observer = captain === hostRoom.seatId ? other : refreshed;
    const paused = await observer.next(room => !room.seats.find(seat => seat.id === captain)!.connected);
    expect(paused.game!.activePlayerId).toBe(captain);
    expect(paused.game!.revision).toBe(0);
    const reconnect = subscription(active);
    const resumed = await reconnect.next(room => room.seats.every(seat => seat.connected));
    expect(resumed.game).toEqual(paused.game!.seatId === resumed.seatId ? paused.game : (await active.room()).game);
    expect(resumed.game!.activePlayerId).toBe(captain);
  });

  test("complete attempt, private pending choices, terminal retry rotates Captain", async () => {
    const { host, guest } = await pair();
    await host.action({ type: "start" });
    const first = await host.room();
    expect((await host.action({ type: "retry" })).status).toBe(409);
    // Explicitly reach a successful dual choice before the bounded solver finishes.
    for (let count = 0; count < 2; count++) {
      const rooms = await Promise.all([host.room(), guest.room()]);
      const index = rooms.findIndex(room => room.seatId === room.game!.activePlayerId);
      const room = rooms[index]!;
      const wire = room.game!.stands.find(stand => stand.ownerId === room.seatId)!.wires[0]!;
      expect((await [host, guest][index]!.action({ type: "command", command: { type: "clue", wireId: wire.id } })).status).toBe(200);
    }
    const views = await Promise.all([host.room(), guest.room()]);
    const actor = views.findIndex(room => room.seatId === room.game!.activePlayerId);
    const own = views[actor]!.game!.stands.filter(stand => stand.ownerId === views[actor]!.seatId).flatMap(stand => stand.wires);
    const target = views[1 - actor]!.game!.stands.filter(stand => stand.ownerId !== views[actor]!.seatId).flatMap(stand => stand.wires).find(wire => own.some(tile => tile.face!.sortKey === wire.face!.sortKey))!;
    await [host, guest][actor]!.action({ type: "command", command: { type: "dual", keys: [target.face!.sortKey / 10], targets: [target.id] } });
    const pending = await Promise.all([host.room(), guest.room()]);
    expect(pending[actor]!.game!.pending!.options!.length).toBeGreaterThan(0);
    expect(pending[1 - actor]!.game!.pending).toEqual({ ownerId: pending[actor]!.seatId });
    expect((await [host, guest][1 - actor]!.action({ type: "command", command: { type: "choose", wireId: pending[actor]!.game!.pending!.options![0] } })).status).toBe(400);
    await finishTraining(host, guest);
    expect((await host.room()).game!.phase).toBe("won");
    expect((await host.action({ type: "retry" })).status).toBe(200);
    const retry = await host.room();
    expect(retry.attempt).toBe(2);
    expect(retry.game!.captainId).not.toBe(first.game!.captainId);
    expect(retry.game!.revision).toBe(0);
    expect(retry.game!.history).toEqual([]);
    expect(retry.game!.phase).toBe("initialClues");
  });

  test("single-seat start forbidden, explicit leave deletes empty room, idle cleanup preserves online rooms", async () => {
    let clock = 0;
    const server = setup({ now: () => clock, idleMs: 100 });
    const host = new Browser(server); await host.register("Only"); await host.request("/api/rooms", { visibility: "public" });
    expect((await host.action({ type: "start" })).status).toBe(409);
    await host.action({ type: "leave" });
    expect(await (await host.request("/api/rooms")).json()).toEqual([]);
    await host.request("/api/rooms", { visibility: "public" });
    const stream = subscription(host); await stream.next();
    clock = 1000;
    expect((await host.room()).seats.length).toBe(1);
    const offline = new Browser(server); await offline.register("Offline"); await offline.request("/api/rooms", { visibility: "public" });
    const expiredId = (await offline.room()).id;
    clock = 2000;
    expect((await offline.state()).room).toBeNull();
    expect((await host.room()).seats.length).toBe(1);
    const directory = await (await host.request("/api/rooms")).json() as { id: string }[];
    expect(directory.some(room => room.id === expiredId)).toBe(false);
  });

  test("private rooms are unlisted but joinable by code; only the host changes visibility in the lobby", async () => {
    const server = setup();
    const host = new Browser(server), guest = new Browser(server);
    await host.register("Host"); await guest.register("Guest");
    const listed = async () => (await (await guest.request("/api/rooms")).json() as { id: string }[]).map(room => room.id);
    for (const body of [{}, { visibility: "secret" }, { visibility: "private", extra: 1 }]) expect((await host.request("/api/rooms", body)).status).toBe(400);
    expect((await host.request("/api/rooms", { visibility: "private" })).status).toBe(201);
    const room = await host.room();
    expect(room.id).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(room.visibility).toBe("private");
    expect(await listed()).toEqual([]);
    expect((await guest.request(`/api/rooms/${room.id.toLowerCase()}/join`, {})).status).toBe(200);
    expect((await guest.action({ type: "visibility", visibility: "public" })).status).toBe(409);
    expect((await host.action({ type: "visibility", visibility: "secret" })).status).toBe(400);
    expect((await host.action({ type: "visibility", visibility: "public" })).status).toBe(200);
    expect((await guest.room()).visibility).toBe("public");
    expect(await listed()).toEqual([room.id]);
    expect((await host.action({ type: "visibility", visibility: "private" })).status).toBe(200);
    expect(await listed()).toEqual([]);
    expect((await host.action({ type: "start" })).status).toBe(200);
    expect((await host.action({ type: "visibility", visibility: "public" })).status).toBe(409);
  });

  test("behind a TLS proxy, checks the public origin and marks cookies Secure", async () => {
    const browser = new Browser(setup({ publicOrigin: "https://play.example.com" }));
    const accepted = await browser.request("/api/session", { name: "Ada" }, { Origin: "https://play.example.com" });
    expect(accepted.status).toBe(200);
    expect(accepted.headers.get("set-cookie")).toContain("; Secure");
    expect((await browser.request("/api/session", { name: "Ada" }, { Origin: browser.server.url.origin })).status).toBe(403);
  });

  test("health check and client bundle revalidation", async () => {
    const server = setup({ cacheClient: true });
    expect((await fetch(new URL("/healthz", server.url))).status).toBe(200);
    const etag = (await fetch(new URL("/app.js", server.url))).headers.get("etag")!;
    for (const value of [etag, `W/${etag}`]) expect((await fetch(new URL("/app.js", server.url), { headers: { "If-None-Match": value } })).status).toBe(304);
  });

  test("allows opening the page from another site without allowing cross-site API requests", async () => {
    const server = setup();
    const headers = { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" };
    for (const path of ["/", "/?room=example"]) expect((await fetch(new URL(path, server.url), { headers })).status).toBe(200);
    expect((await fetch(new URL("/?room=example", server.url), { headers: { ...headers, "sec-fetch-dest": "iframe" } })).status).toBe(403);
    expect((await fetch(new URL("/api/rooms?room=example", server.url), { headers })).status).toBe(403);
  });

  test("serves only handoff visuals, rejects audio and traversal; no game files", async () => {
    const server = setup();
    expect((await fetch(new URL("/assets/wires/wire-blue.svg", server.url))).status).toBe(200);
    for (const path of ["/assets/audio/music/bomb-busters.ogg", "/assets/%2e%2e%2fASSETS.md", "/src/game/setup.ts", "/assets/audio/sfx/click.ogg", "/assets/wires/wire-blue.svg%00"]) {
      expect((await fetch(new URL(path, server.url))).status).toBe(404);
    }
  });
});
