import { log } from "./log";
import { startServer } from "./server";
import { postgresStore, type SavedState, type Store } from "./store";

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Invalid PORT");
const publicOrigin = process.env.PUBLIC_ORIGIN;
if (publicOrigin && (!/^https?:/.test(publicOrigin) || new URL(publicOrigin).origin !== publicOrigin)) throw new Error("PUBLIC_ORIGIN must be a bare origin such as https://play.example.com");
const production = process.env.NODE_ENV === "production";

async function load(store: Store): Promise<SavedState> {
  for (let attempt = 1; ; attempt++) {
    try { return await store.load(); }
    catch (error) {
      // Starting empty would silently end every saved game, so give up instead.
      if (attempt === 5) throw error;
      log("warn", "database-load-retry", { attempt, error });
      await Bun.sleep(1000 * attempt);
    }
  }
}
const store = process.env.DATABASE_URL ? postgresStore(process.env.DATABASE_URL) : undefined;
if (!store && production) log("warn", "no-database", { effect: "a restart ends every game" });
const saved = store && await load(store);
const server = startServer({
  port,
  hostname: process.env.HOST ?? "127.0.0.1",
  publicOrigin: publicOrigin || undefined,
  cacheClient: production,
  store,
  saved,
  rateLimit: true,
  clientIpHeader: process.env.CLIENT_IP_HEADER || undefined,
});
log("info", "started", { url: String(server.url), persistent: !!store, rooms: saved?.rooms.length ?? 0, sessions: saved?.sessions.length ?? 0 });

let stopping = false;
async function shutdown(reason: string, code: number) {
  if (stopping) return;
  stopping = true;
  log("info", "stopping", { reason });
  // Open WebSockets never finish on their own, so a graceful stop would hang until killed.
  await server.stop(true);
  await store?.close().catch(() => {});
  process.exit(code);
}
for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => { void shutdown(signal, 0); });
for (const event of ["uncaughtException", "unhandledRejection"] as const) process.on(event, (error: unknown) => {
  log("error", event, { error });
  void shutdown(event, 1);
});
