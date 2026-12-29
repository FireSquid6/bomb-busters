import { log } from "./log";
import type { Batch, Store } from "./store";

/** Saves changed records in the background, one batch at a time, so play never waits for the database. */
export class WriteBehind {
  private sessions = new Set<string>();
  private rooms = new Set<string>();
  private running: Promise<void> | null = null;
  private failures = 0;
  private wake: (() => void) | undefined;
  private abandoned = false;

  constructor(private store: Store, private collect: (sessions: Set<string>, rooms: Set<string>) => Batch, private retryMs = 500) {}

  session(key: string) { this.sessions.add(key); this.start(); }
  room(id: string) { this.rooms.add(id); this.start(); }

  private start() {
    this.running ??= this.run().finally(() => {
      this.running = null;
      // A record may be marked after the loop ends but before this callback runs.
      if ((this.sessions.size || this.rooms.size) && !this.abandoned) this.start();
    });
  }
  private async run() {
    // Callers mark records in the middle of a change; collect only once it is complete.
    await null;
    while ((this.sessions.size || this.rooms.size) && !this.abandoned) {
      const { sessions, rooms } = this;
      this.sessions = new Set();
      this.rooms = new Set();
      try {
        await this.store.save(this.collect(sessions, rooms));
        if (this.failures) log("info", "save-recovered", { failures: this.failures });
        this.failures = 0;
      } catch (error) {
        for (const key of sessions) this.sessions.add(key);
        for (const id of rooms) this.rooms.add(id);
        this.failures++;
        log("error", "save-failed", { failures: this.failures, error });
        await new Promise<void>(resolve => {
          const timer = setTimeout(resolve, Math.min(30_000, this.retryMs * 2 ** this.failures));
          this.wake = () => { clearTimeout(timer); resolve(); };
        });
        this.wake = undefined;
      }
    }
  }
  /** Returns false if changes were still unsaved at the deadline. */
  async drain(timeoutMs: number): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (this.running && Date.now() < deadline) {
      this.wake?.();
      await Promise.race([this.running, Bun.sleep(Math.min(250, Math.max(0, deadline - Date.now())))]);
    }
    this.abandoned = true;
    this.wake?.();
    return !this.sessions.size && !this.rooms.size && !this.running;
  }
}
