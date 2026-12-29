import { afterEach, describe, expect, test } from "bun:test";
import { SQL } from "bun";
import { createGame, missionCatalog, seededRandom } from "../game";
import type { ServerEvent, SessionView } from "./protocol";
import { RateLimit, clientKey } from "./rate-limit";
import { startServer } from "./server";
import { postgresStore, type Batch, type SavedState, type Store } from "./store";
import { WriteBehind } from "./write-behind";

type Server = ReturnType<typeof startServer>;
const cleanups: (() => unknown)[] = [];
afterEach(async () => { for (const cleanup of cleanups.splice(0).reverse()) await cleanup(); });

function setup(options: Parameters<typeof startServer>[0] = {}) {
  const server = startServer({ port: 0, random: seededRandom(140), ...options });
  cleanups.push(() => server.stop(true));
  return server;
}
class Browser {
  cookie = "";
  constructor(public origin: string | URL, readonly headers: Record<string, string> = {}) {}
  async request(path: string, body?: unknown) {
    const response = await fetch(new URL(path, this.origin), {
      method: body === undefined ? "GET" : "POST",
      headers: { ...this.headers, Cookie: this.cookie, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const cookie = response.headers.get("set-cookie");
    if (cookie) this.cookie = cookie.split(";")[0]!;
    return response;
  }
  async room() { return (await (await this.request("/api/session")).json() as SessionView).room; }
  async action(action: unknown) {
    const room = (await this.room())!;
    return this.request(`/api/rooms/${room.id}/action`, { revision: room.revision, attempt: room.attempt, action });
  }
  async listen() {
    const url = new URL("/api/events", this.origin); url.protocol = "ws:";
    const BunWebSocket = WebSocket as unknown as new (url: URL, options: Bun.WebSocketOptions) => WebSocket;
    const socket = new BunWebSocket(url, { headers: { Cookie: this.cookie } });
    cleanups.push(() => socket.close());
    const events: ServerEvent[] = [];
    socket.addEventListener("message", event => events.push(JSON.parse(String(event.data))));
    await new Promise((resolve, reject) => { socket.addEventListener("open", resolve); socket.addEventListener("error", reject); });
    return { socket, events };
  }
}
async function until(check: () => unknown | Promise<unknown>) {
  for (let count = 0; count < 200; count++) { if (await check()) return; await Bun.sleep(10); }
  throw new Error("Condition was never met");
}
async function table(origin: string | URL, names = ["Host", "Guest"]) {
  const browsers = names.map(() => new Browser(origin));
  for (const [index, browser] of browsers.entries()) expect((await browser.request("/api/session", { name: names[index] })).status).toBe(200);
  await browsers[0]!.request("/api/rooms", { visibility: "public" });
  const { id } = (await browsers[0]!.room())!;
  for (const browser of browsers.slice(1)) expect((await browser.request(`/api/rooms/${id}/join`, {})).status).toBe(200);
  return browsers;
}
function memoryStore() {
  const sessions = new Map<string, SavedState["sessions"][number]>(), rooms = new Map<string, SavedState["rooms"][number]>();
  const store: Store & { failing: boolean; state(): SavedState } = {
    failing: false,
    state: () => structuredClone({ sessions: [...sessions.values()], rooms: [...rooms.values()] }),
    async load() { return this.state(); },
    async save(batch) {
      if (this.failing) throw new Error("offline");
      const copy = JSON.parse(JSON.stringify(batch)) as Batch;
      for (const session of copy.sessions) sessions.set(session.key, session);
      for (const room of copy.rooms) rooms.set(room.id, room);
      for (const key of copy.deletedSessions) sessions.delete(key);
      for (const id of copy.deletedRooms) rooms.delete(id);
    },
    async close() {},
  };
  return store;
}

describe("persistence", () => {
  test("every mission's state survives JSON storage", () => {
    for (const { id } of missionCatalog) for (const count of [2, 5]) {
      const game = createGame({ mission: id, playerIds: Array.from({ length: count }, (_, index) => `p${index}`), seed: id, now: 1 });
      expect(JSON.parse(JSON.stringify(game))).toEqual(game);
    }
  });

  test("a restart keeps seats and games, pauses timers and never stores usable tokens", async () => {
    const store = memoryStore();
    let time = 1_700_000_000_000;
    const now = () => time;
    const first = setup({ store, now });
    const [host, guest] = await table(first.url);
    await host!.action({ type: "mission", mission: 10 });
    await host!.action({ type: "start" });
    for (let turn = 0; turn < 2; turn++) for (const browser of [host!, guest!]) {
      const { game, seatId } = (await browser.room())!;
      if (game!.phase !== "initialClues" || game!.activePlayerId !== seatId) continue;
      const wire = game!.stands.filter(stand => stand.ownerId === seatId).flatMap(stand => stand.wires).find(wire => wire.face!.color === "blue")!;
      expect((await browser.action({ type: "command", command: { type: "clue", wireId: wire.id } })).status).toBe(200);
    }
    const before = (await host!.room())!;
    expect(before.game!.phase).toBe("playing");
    time += 60_000;
    await first.stop(true);
    expect(JSON.stringify(store.state())).not.toContain(host!.cookie.slice("bb_seat=".length));
    // Far longer than the mission lasts, but shorter than room expiry.
    time += 60 * 60_000;
    const second = setup({ store, now, saved: await store.load() });
    host!.origin = guest!.origin = second.url;
    const after = (await host!.room())!;
    expect(after.revision).toBeGreaterThan(before.revision);
    expect(after.game!.phase).toBe("playing");
    expect(after.game!.stands).toEqual(before.game!.stands);
    const left = (room: typeof before) => room.game!.missionRules!.timer!.deadline - room.game!.missionRules!.timer!.serverNow;
    expect(left(after)).toBe(left(before) - 60_000);
    expect((await guest!.room())!.seatId).not.toBe(after.seatId);
    expect((await host!.action({ type: "reset" })).status).toBe(200);
  });

  test("a room with a missing seat is dropped and its other players are freed", async () => {
    const store = memoryStore();
    const first = setup({ store });
    const [host] = await table(first.url);
    await first.stop(true);
    const saved = await store.load();
    saved.sessions = saved.sessions.filter(session => session.name !== "Guest");
    host!.origin = setup({ saved }).url;
    expect(await host!.room()).toBeNull();
    expect((await host!.request("/api/rooms", { visibility: "private" })).status).toBe(201);
  });

  test("play continues through a database outage and is saved afterwards", async () => {
    const store = memoryStore();
    store.failing = true;
    const server = setup({ store });
    const [host] = await table(server.url);
    await host!.action({ type: "start" });
    expect(store.state().rooms).toEqual([]);
    store.failing = false;
    await server.stop(true);
    expect(store.state().rooms[0]!.game).not.toBeNull();
    expect(store.state().sessions).toHaveLength(2);
  });

  test("drain reports changes that could not be saved", async () => {
    const store = memoryStore();
    store.failing = true;
    const writes = new WriteBehind(store, () => ({ sessions: [], rooms: [], deletedSessions: [], deletedRooms: [] }), 1);
    writes.room("A");
    expect(await writes.drain(50)).toBe(false);
  });

  test("expired and emptied records are deleted from the store", async () => {
    const store = memoryStore();
    let time = 1_000_000;
    const server = setup({ store, now: () => time, idleMs: 100 });
    const [host, guest] = await table(server.url);
    await guest!.action({ type: "leave" });
    await host!.action({ type: "leave" });
    await until(() => store.state().rooms.length === 0 && store.state().sessions.every(session => !session.roomId));
    time += 1000;
    await fetch(new URL("/healthz", server.url));
    await until(() => store.state().sessions.length === 0);
  });
});

describe("missing players", () => {
  test("leaving mid-game returns the rest to the lobby", async () => {
    const [host, guest, third] = await table(setup().url, ["Host", "Guest", "Third"]);
    await host!.action({ type: "start" });
    expect((await guest!.action({ type: "leave" })).status).toBe(200);
    expect(await guest!.room()).toBeNull();
    const room = (await third!.room())!;
    expect(room.game).toBeNull();
    expect(room.seats).toHaveLength(2);
    expect((await host!.action({ type: "start" })).status).toBe(200);
  });

  test("only the host can remove a player, who is told", async () => {
    const [host, guest] = await table(setup().url);
    const { events } = await guest!.listen();
    await host!.action({ type: "start" });
    const { seatId, id } = (await guest!.room())!;
    const hostSeat = (await host!.room())!.seatId;
    expect((await guest!.action({ type: "kick", seatId: hostSeat })).status).toBe(409);
    expect((await host!.action({ type: "kick", seatId: hostSeat })).status).toBe(409);
    expect((await host!.action({ type: "kick", seatId })).status).toBe(200);
    await until(() => events.some(event => event.type === "left"));
    expect(events.at(-1)).toEqual({ type: "left", roomId: id, kicked: true });
    expect(await guest!.room()).toBeNull();
    expect((await host!.room())!.game).toBeNull();
  });

  test("a disconnected host loses the role after the grace period, but not on a quick refresh", async () => {
    const [host, guest] = await table(setup({ hostGraceMs: 150 }).url);
    const hostSeat = (await host!.room())!.seatId;
    const first = await host!.listen();
    await guest!.listen();
    first.socket.close();
    await until(async () => !(await guest!.room())!.seats[0]!.connected);
    const second = await host!.listen();
    await Bun.sleep(250);
    expect((await guest!.room())!.hostId).toBe(hostSeat);
    second.socket.close();
    await until(async () => (await guest!.room())!.hostId !== hostSeat);
  });
});

describe("abuse protection", () => {
  test("token buckets refill and stay bounded", () => {
    let time = 0;
    const limit = new RateLimit(2, 100, () => time, 3);
    expect([limit.take("a"), limit.take("a"), limit.take("a")]).toEqual([true, true, false]);
    time = 100;
    expect([limit.take("a"), limit.take("a")]).toEqual([true, false]);
    for (const key of ["b", "c", "d", "e"]) expect(limit.take(key)).toBe(true);
  });

  test("IPv6 clients are grouped by network", () => {
    expect(clientKey("203.0.113.9")).toBe("203.0.113.9");
    expect(clientKey("::ffff:203.0.113.9")).toBe("203.0.113.9");
    expect(clientKey("2001:db8:1:2::5")).toBe(clientKey("2001:0DB8:1:2:ffff:1:2:3"));
    expect(clientKey("2001:db8::5")).toBe(clientKey("2001:db8:0:0:9::1"));
    expect(clientKey("2001:db8:1:3::5")).not.toBe(clientKey("2001:db8:1:2::5"));
  });

  test("new sessions are limited per address, using the proxy header only when configured", async () => {
    const register = async (server: Server, address: string) => (await new Browser(server.url, { "Fly-Client-IP": address }).request("/api/session", { name: "x" })).status;
    const proxied = setup({ rateLimit: true, clientIpHeader: "Fly-Client-IP" });
    const statuses = [];
    for (let count = 0; count < 21; count++) statuses.push(await register(proxied, "203.0.113.1"));
    expect(statuses.filter(status => status === 200)).toHaveLength(20);
    expect(statuses.at(-1)).toBe(429);
    expect(await register(proxied, "203.0.113.2")).toBe(200);
    const direct = setup({ rateLimit: true });
    for (let count = 0; count < 20; count++) await register(direct, `203.0.113.${count}`);
    expect(await register(direct, "203.0.113.99")).toBe(429);
  });

  test("abandoned sessions make way for new players at capacity", async () => {
    const server = setup();
    const [host] = await table(server.url);
    for (let count = 0; count < 1000; count++) expect((await new Browser(server.url).request("/api/session", { name: "idle" })).status).toBe(200);
    expect(await host!.room()).not.toBeNull();
  });

  test("names reject invisible trickery but allow emoji", async () => {
    const browser = new Browser(setup().url);
    for (const name of ["\u202eevil", "a\u200bb", "\u200d", "\u2028"]) expect((await browser.request("/api/session", { name })).status).toBe(400);
    for (const name of ["Zoë", "愛", "👩‍🚀"]) expect((await browser.request("/api/session", { name })).status).toBe(200);
  });

  test("security headers cover pages, assets and API; HSTS only on HTTPS", async () => {
    const server = setup({ publicOrigin: "https://play.example.com" });
    for (const path of ["/", "/privacy.html", "/app.js", "/assets/wires/wire-blue.svg", "/api/session"]) {
      const { headers } = await fetch(new URL(path, server.url));
      expect(headers.get("content-security-policy")).toContain("connect-src 'self' wss://play.example.com;");
      expect(headers.get("x-frame-options")).toBe("DENY");
      expect(headers.get("strict-transport-security")).toBeTruthy();
    }
    expect((await fetch(setup().url)).headers.get("strict-transport-security")).toBeNull();
  });

  test("activity renews the seat cookie at most hourly", async () => {
    let time = 1_000_000;
    const browser = new Browser(setup({ now: () => time }).url);
    await browser.request("/api/session", { name: "Ada" });
    expect((await browser.request("/api/session")).headers.get("set-cookie")).toBeNull();
    time += 60 * 60_000;
    expect((await browser.request("/api/session")).headers.get("set-cookie")).toContain("Max-Age=86400");
    expect((await browser.request("/api/session")).headers.get("set-cookie")).toBeNull();
  });
});

const databaseUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!databaseUrl)("Postgres (set TEST_DATABASE_URL to a disposable server)", () => {
  async function database() {
    const admin = new SQL({ url: databaseUrl!, max: 1 });
    const name = `bomb_busters_test_${crypto.randomUUID().replaceAll("-", "")}`;
    await admin.unsafe(`CREATE DATABASE ${name}`);
    cleanups.push(async () => { await admin.unsafe(`DROP DATABASE ${name} WITH (FORCE)`); await admin.close(); });
    const url = new URL(databaseUrl!);
    url.pathname = `/${name}`;
    // Neon's copied connection strings include this option.
    url.searchParams.set("channel_binding", "require");
    return url.href;
  }

  test("saves, updates, deletes and migrates once", async () => {
    const url = await database();
    const store = postgresStore(url), again = postgresStore(url);
    cleanups.push(() => store.close(), () => again.close());
    await Promise.all([store.load(), again.load()]);
    const game = createGame({ mission: 10, playerIds: ["p1", "p2"], seed: 1, now: 5 });
    const session = { key: "k1", id: "p1", name: "O'Zoë \\ 👩‍🚀", roomId: "ROOM22", touched: 1_700_000_000_123 };
    const room = { id: "ROOM22", hostId: "p1", visibility: "private" as const, mission: 10, seats: ["k1"], revision: 3, attempt: 1, game, previous: null, touched: 7, savedAt: 1_700_000_000_456 };
    const none = { sessions: [], rooms: [], deletedSessions: [], deletedRooms: [] };
    await store.save({ ...none, sessions: [session], rooms: [room] });
    expect(await again.load()).toEqual({ sessions: [session], rooms: [room] });
    await store.save({ ...none, sessions: [{ ...session, roomId: null }], deletedRooms: ["ROOM22"] });
    expect(await again.load()).toEqual({ sessions: [{ ...session, roomId: null }], rooms: [] });
    const sql = new SQL(url.replace("?channel_binding=require", ""));
    await sql`INSERT INTO rooms VALUES ('OLD222', 0, ${JSON.stringify({ ...room, id: undefined })}::text::jsonb, now())`;
    await sql.close();
    expect((await store.load()).rooms[0]!.game).toBeNull();
  });

  for (const signal of ["SIGTERM", "SIGKILL"] as const) test(`the real process resumes a game after ${signal}`, async () => {
    const url = await database();
    async function launch() {
      const child = Bun.spawn([process.execPath, "src/server/index.ts"], { env: { ...process.env, DATABASE_URL: url, PORT: "0", HOST: "127.0.0.1", NODE_ENV: "production", PUBLIC_ORIGIN: "" }, stdout: "pipe", stderr: "inherit" });
      cleanups.push(() => child.kill("SIGKILL"));
      const reader = child.stdout.getReader();
      let output = "";
      while (!output.includes('"started"')) output += new TextDecoder().decode((await reader.read()).value);
      return { child, url: JSON.parse(output.split("\n").find(line => line.includes('"started"'))!).url as string };
    }
    const first = await launch();
    const [host, guest] = await table(first.url);
    await host!.action({ type: "start" });
    await host!.listen(); await guest!.listen();
    const before = (await guest!.room())!;
    // A crash may lose changes made in the last moments; give the background save time to finish.
    if (signal === "SIGKILL") await Bun.sleep(300);
    first.child.kill(signal);
    const code = await first.child.exited;
    if (signal === "SIGTERM") expect(code).toBe(0);
    guest!.origin = (await launch()).url;
    const after = (await guest!.room())!;
    expect(after.game).toEqual(before.game);
    expect(after.seatId).toBe(before.seatId);
  }, 20_000);
});
