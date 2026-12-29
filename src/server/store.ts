import { SQL } from "bun";
import type { GameState } from "../game";
import type { Visibility } from "./protocol";

export interface SavedSession { key: string; id: string; name: string; roomId: string | null; touched: number }
export interface SavedRoom {
  id: string; hostId: string; visibility: Visibility; mission: number;
  /** Session keys in seat order. */
  seats: string[];
  revision: number; attempt: number; game: GameState | null; previous: GameState | null; touched: number;
  savedAt: number;
}
export interface SavedState { sessions: SavedSession[]; rooms: SavedRoom[] }
export interface Batch extends SavedState { deletedSessions: string[]; deletedRooms: string[] }
export interface Store {
  load(): Promise<SavedState>;
  /** All or nothing: a room must never be stored without its seats' sessions. */
  save(batch: Batch): Promise<void>;
  close(): Promise<void>;
}

/** Bump when a stored GameState can no longer be played by new code; affected rooms return to the lobby. */
const gameVersion = 1;
const saveTimeoutMs = 15_000;

// Append only: databases record how many of these they have already run.
const migrations = [
  `CREATE TABLE sessions (
    key text PRIMARY KEY,
    id text NOT NULL UNIQUE,
    name text NOT NULL,
    room_id text,
    touched timestamptz NOT NULL
  );
  CREATE TABLE rooms (
    id text PRIMARY KEY,
    game_version integer NOT NULL,
    data jsonb NOT NULL,
    saved_at timestamptz NOT NULL
  );`,
];

export function postgresStore(databaseUrl: string): Store {
  const url = new URL(databaseUrl);
  // Neon's copied URLs include this libpq option, which Bun would forward as an unknown server setting.
  url.searchParams.delete("channel_binding");
  // Neon suspends after five idle minutes, so drop our idle connection before the server does.
  const connect = () => new SQL({ url: url.href, max: 1, idleTimeout: 60, connectionTimeout: 10 });
  let sql = connect();

  async function migrate() {
    await sql.begin(async tx => {
      await tx`SELECT pg_advisory_xact_lock(7262001)`;
      await tx`CREATE TABLE IF NOT EXISTS schema_migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
      const [row] = await tx`SELECT coalesce(max(version), 0)::int AS version FROM schema_migrations`;
      for (let version = row.version as number; version < migrations.length; version++) {
        await tx.unsafe(migrations[version]!);
        await tx`INSERT INTO schema_migrations (version) VALUES (${version + 1})`;
      }
    });
  }

  async function write(batch: Batch) {
    await sql.begin(async tx => {
      for (const { key, id, name, roomId, touched } of batch.sessions) {
        await tx`INSERT INTO sessions (key, id, name, room_id, touched) VALUES (${key}, ${id}, ${name}, ${roomId}, ${new Date(touched)})
          ON CONFLICT (key) DO UPDATE SET name = excluded.name, room_id = excluded.room_id, touched = excluded.touched`;
      }
      for (const { id, savedAt, ...data } of batch.rooms) {
        // The text cast stops the driver from encoding the JSON a second time, as a JSON string.
        await tx`INSERT INTO rooms (id, game_version, data, saved_at) VALUES (${id}, ${gameVersion}, ${JSON.stringify(data)}::text::jsonb, ${new Date(savedAt)})
          ON CONFLICT (id) DO UPDATE SET game_version = excluded.game_version, data = excluded.data, saved_at = excluded.saved_at`;
      }
      for (const key of batch.deletedSessions) await tx`DELETE FROM sessions WHERE key = ${key}`;
      for (const id of batch.deletedRooms) await tx`DELETE FROM rooms WHERE id = ${id}`;
    });
  }

  return {
    async load() {
      await migrate();
      const sessions = await sql`SELECT key, id, name, room_id, touched FROM sessions`;
      const rooms = await sql`SELECT id, game_version, data, saved_at FROM rooms`;
      return {
        sessions: sessions.map((row: any) => ({ key: row.key, id: row.id, name: row.name, roomId: row.room_id, touched: row.touched.getTime() })),
        rooms: rooms.map((row: any) => ({
          ...row.data, id: row.id, savedAt: row.saved_at.getTime(),
          ...(row.game_version === gameVersion ? {} : { game: null, previous: null }),
        })),
      };
    },
    async save(batch) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const work = write(batch);
      try {
        await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Database save timed out")), saveTimeoutMs); })]);
      } catch (error) {
        work.catch(() => {});
        // A stalled connection would block every later save, because the pool holds only one.
        const broken = sql;
        sql = connect();
        void broken.close({ timeout: 0 }).catch(() => {});
        throw error;
      } finally { clearTimeout(timer); }
    },
    async close() { await sql.close({ timeout: 1 }); },
  };
}
