# Multiplayer server (G2 foundation, missions 1–19 extension)

## Run and scope

From the checkout root, `bun install --frozen-lockfile`, then `bun start`. Default: `http://127.0.0.1:3000`; `HOST=0.0.0.0 PORT=3000 bun start` enables trusted LAN access. `PORT=0` chooses a free port. Behind a TLS proxy, set `PUBLIC_ORIGIN` to the browser-facing origin (e.g. `https://play.example.com`), otherwise origin checks reject every POST. `NODE_ENV=production` bundles the client once per process; `GET /healthz` returns 503 if that bundle fails. The `Dockerfile` sets production defaults. Use HTTPS through a same-origin reverse proxy for anything outside a trusted machine/LAN. HTTP does not protect seat cookies from network observers. No accounts, chat, spectators or audio.

`bun test` runs engine, server and client tests; `bun run typecheck` checks TypeScript. Dependencies are project-local pinned development packages, not global installs. Bun itself is supplied by the existing Nix profile (`/home/firesquid/.nix-profile/bin/bun` on the implementation host).

The Bun server is authoritative and uses fresh independent `node:crypto.randomBytes` draws for **both** initial deals and retries, never a replayable seed or `Math.random`. The exported `startServer({ port, hostname, random, now, schedule, idleMs, webRoot })` has trusted test seams, not remotely configurable options. Room state never crosses the projection boundary. Credential and seat IDs always use independent 256-bit crypto randomness, including in tests. Room IDs are the six-character room codes (about 30 bits, case-insensitive). They are the only thing protecting a private room, so join attempts are rate limited.

## Browser wire contract

Import **types only** from `src/server/protocol.ts` (which references game types). Never import server runtime or engine setup into the browser. HTTP is JSON, same-origin, with cookies automatically included. Every POST requires `Content-Type: application/json`. Unknown or surplus payload properties reject. Display names are trimmed, 1–32 characters, without control characters; names are labels, not unique identity. Render labels/history as text, never injected HTML.

| Request | Body | Success |
| --- | --- | --- |
| `POST /api/session` | `{ "name": "Ada" }` | `SessionView`; creates capability or updates existing display name |
| `GET /api/session` | none | `SessionView` (refresh/recovery) |
| `GET /api/rooms` | none | `LobbySummary[]`, only **public**, open, non-full lobbies |
| `POST /api/rooms` | `{ "visibility": "public" \| "private" }` | `SessionView`, HTTP 201 |
| `POST /api/rooms/:id/join` | `{}` | `SessionView` |
| `POST /api/rooms/:id/action` | `ActionRequest` below | `SessionView` |
| WebSocket `/api/events` | no client messages | `{ type: "room", room: RoomView }` on connection and every room/presence change; `{ type: "left", roomId, kicked }` when this seat leaves or is removed |

Except initial session registration and static assets, endpoints require the seat cookie. The directory contains counts/host labels, never player/game views. There is no arbitrary room-view endpoint. Connect the WebSocket before create/join (or after session recovery); it follows that browser's current room. Client WebSocket messages close the connection with code 1008. All actions use HTTP; do not auto-submit private sole choices.

```ts
interface ActionRequest {
  revision: number; // RoomView.revision, not GameView.revision
  attempt: number;  // RoomView.attempt; lobby starts at 0, each deal increments
  action:
    | { type: "mission"; mission: number } // catalog IDs 1–19, host in lobby
    | { type: "visibility"; visibility: "public" | "private" } // host in lobby
    | { type: "start" }                    // host, lobby, 2–5 seats
    | { type: "retry" }                    // host, won/lost only
    | { type: "reset" }                    // host, any running/finished attempt
    | { type: "leave" }                    // any time; ends a running attempt
    | { type: "kick"; seatId: string }     // host, any other seat; ends a running attempt
    | { type: "command"; command: Command };
}
```

`SessionView = { name, room: RoomView | null }`. `RoomView` has `id`, `hostId`, `visibility`, `seatId`, `mission`, `revision`, `attempt`, `seats: { id, name, connected }[]`, and `game: GameView | null`. `GameView` and `Command` are defined in `src/game/types.ts`; legal shapes and private pending-choice behavior are documented in `docs/rules.md`. Submit `{type:"command",command}` with no actor/seat parameter. Engine actor identity is derived only from the capability. The server checks **both** current attempt and room revision before applying commands with the current engine revision. Presence/name changes also increment room revision; on 409 fetch session state and ask the user to act again, never replay a queued action blindly. If HTTP and WebSocket responses overlap, discard snapshots with an older room revision. A leave response has `room:null`; clear local room immediately.

Errors are `{ error }`: `invalid-request` (400), `unauthorized` (401/403), `conflict` (409), `not-found` (404), `capacity` (503), `rate-limited` (429, with `Retry-After`), `internal` (500). Rule rejection uses the same generic invalid-request error, not hidden eligibility diagnostics. No authoritative state, capability, random source, or other seat's projection appears in a response or public log.

The cookie `bb_seat` is HttpOnly, SameSite=Strict, Path=/, 24-hour lifetime renewed at most hourly by activity, Secure when `PUBLIC_ORIGIN` is HTTPS. It is an unguessable per-browser bearer capability, **not user authentication**; another tab shares the seat, another browser profile does not. Do not place capabilities in URLs/localStorage or log/share cookies. Same-origin Origin and Sec-Fetch-Site checks protect writes/upgrades; no CORS grants. A stolen capability controls that seat. Clearing/expiring the cookie loses access; there is no account recovery.

## Lobby, presence, retry and cleanup rulings

- One browser capability has at most one seat in one room. Lobbies hold at most five; host selects mission and starts at 2–5. No late joins once started. Starting does not require every seat to have an open socket: missing input waits, but mission 10/19 countdowns continue and may end the attempt.
- Refresh never releases a seat. A seat is connected while **any** of its sockets remains open; overlapping tabs/refresh cannot falsely mark the replacement offline. Name, seat order, host and active/pending player remain unchanged on disconnect. Transport presence never skips a turn, supplies a choice or consumes a gameplay revision.
- Leaving, or being removed by the host, frees the seat at any time. Every mission needs all of its dealt hands, so during a game it ends the attempt and returns the rest to the lobby. A removed player may rejoin. If the host leaves, the role goes to the longest-seated connected player, or the longest-seated player if nobody is connected. Last leave deletes the room.
- A host with no open socket for 60 seconds loses the role to the longest-seated connected player and does not get it back automatically. After a restart the 60 seconds start again.
- Host `reset` returns to lobby and aborts even an unfinished attempt. Seats/connections remain. `start` after reset rotates Captain clockwise from the previous attempt and fully redeals; `retry` after won/lost does the same immediately. A lobby mission change applies to the next deal. If anyone joins/leaves between attempts, the prior roster is discarded and the next Captain is freshly drawn. This avoids rotating to a departed seat.
- Mission 10/19 timers affect gameplay as described below; there is no per-seat timeout or automatic choice. Lazy cleanup runs on incoming requests: a room with **all** sockets disconnected and no room mutation for 24 hours is deleted, even if unfinished. Touching a room/presence mutation restarts its idle age; open sockets always protect it. Sessions detached by cleanup stay recoverable for a further idle period, but no game survives cleanup. Detached idle sessions are pruned after 24 hours. Empty lobbies delete immediately. Limits: 100 rooms, 1,000 capabilities, 16 KiB HTTP bodies, 1 KiB subscription messages. At those limits, the longest-idle session without a room or socket, or the longest-idle lobby with nobody connected, is dropped to make space.

## Persistence

Memory is authoritative; `store.ts` keeps a copy in Postgres. `write-behind.ts` saves changed rooms and sessions in the background, one transaction at a time, and retries with backoff, so play continues during a database outage. SIGTERM saves everything before exit, waiting up to 10 seconds. A crash can lose the last moments of play. The database stores only hashes of seat tokens.

At startup the server loads everything or exits after five attempts; it never starts empty when `DATABASE_URL` is set. Mission countdowns are shifted by the time since the room's last save, so downtime does not count. Room revisions jump by 1,000 on load because browsers ignore revisions older than the ones they have seen, which a crash could otherwise cause.

Bump `gameVersion` in `store.ts` when a stored `GameState` would no longer work with new rules code: affected rooms return to the lobby. Append schema changes to `migrations`; never edit an old entry.

**Run one process.** Two would hold different rooms and overwrite each other's saves.

## Abuse limits

Per client address (IPv6 by /64), as burst then refill: API requests 200 then 20 per second; new sessions 20 then 1 per minute; new rooms 10 then 1 per minute; joins 20 then 10 per minute. A session may hold 10 sockets. `index.ts` enables these limits; `startServer` leaves them off for tests. All responses carry a strict Content-Security-Policy, and HTTPS origins also send HSTS. Names cannot contain invisible formatting characters, but there is no profanity filter.

Logs are one JSON object per line, without names, room codes, addresses or cookies.

## Mission rules, projections and authoritative clocks

Mission selection is validated against `src/game/mission-catalog.ts`, the same public catalog used for UI titles/descriptions. Setup and commands use private mission objects in `missions.ts` and equipment objects in `equipment.ts`, coordinated by the shared atomic engine; see `docs/rules.md`. Do not expose these runtime objects or authoritative state through HTTP.

Per-seat views add optional `missionRules` for public mission state, restrictions, roles, current Radar and `{ deadline, serverNow }`. Equipment identities may be `null` (mission 15); covers/reusability and negative clues are explicit metadata. Hidden decks, face-down sequence values and future timer jumps stay server-side. Mission 10 starts play with `activePlayerId: ""`: everyone with a nonempty hand may claim the first turn; a successful `claimTurn` selects the seat atomically. Subsequent claim restrictions and pending-choice locks are enforced by the engine. Mission 18 uses `radarDraw` then `nominate`: reusable Radar is not an independently queryable equipment endpoint. Only current scan answers are projected, never archived in history. Missions 16/18 deadlock flags do not introduce an automatic pass or loss. Mission 17 failed ray clues use the first declared key, not an extra client-selected key.

Timers start only after setup. Mission 10 lasts 15 minutes (12 with two seats); mission 19 is **visual-only, no source audio**, starting at 15:00 and jumping once when displayed remaining time reaches **10:00 → 05:00** (five elapsed minutes). Its adjusted expiry is ten elapsed minutes after start. The implementation follows that stated interpretation of the handoff ambiguity; it does not expose a future jump or timer configuration to players.

The server stores a cancellable one-shot job per timed room at the next jump/deadline. A callback advances the game with `advanceClock`, increments game/room revisions for a due transition and broadcasts per-seat snapshots without waiting for a request. Early callbacks rearm; unrelated name/presence/read updates do not restart the timer. HTTP also advances overdue state after asynchronous body parsing and **before** revision checks or mutation; a request based on the pre-expiry/pre-jump room revision gets 409, not a last-moment action. Snapshot recovery and socket presence paths likewise advance due clocks. At deadline, an unfinished attempt loses with `timeout`, even if a choice is pending; already-terminal outcomes are unchanged. Local countdown zero is never authority to declare a result.

Reset, terminal attempts, room deletion/idle cleanup and server shutdown cancel jobs; stale callbacks cannot mutate a replacement attempt. Retry/reset-start creates fresh timer state after the new setup; reconnect does not pause or restart it. The trusted `schedule(callback, delayMs)` test seam returns a cancellation function and must use the same clock as `now`; neither is HTTP-configurable.

## G3 HTML/TS/CSS handoff (historical foundation)

The following serving contract originated in G2 before the UI existed; the named client files are now implemented.

Client files: `src/client/index.html`, `src/client/app.ts`, `src/client/style.css`. The server serves `/` from index, `/style.css` from that directory, and builds `/app.js` from app.ts using Bun's browser bundler on demand. HTML should use `<script type="module" src="/app.js"></script>` and `<link rel="stylesheet" href="/style.css">`. `webRoot` may override the client directory in isolated tests. Only HTML/JS/CSS are served from the client root; `.ts` sources/server files are not served. Bundling happens on every request in development and once per process with `NODE_ENV=production`.

Use `/assets/...` directly for supplied visual assets from `handoff/public/assets`. Only SVG/WebP/PNG/JPEG/CSS files are allowed, confined by canonical paths; **no audio**, handoff Markdown, source files or directory listings are exposed. This task neither copies nor edits handoff assets. Use common wire backs for hidden faces, never infer/select artwork by a concealed face. Supplied font CSS is `/assets/fonts/fonts.css`. See `handoff/ASSETS.md` for visual integration; ignore its audio suggestions for this release.

## Deterministic checks

### Existing multiplayer checks

`bun test src/server` starts isolated Bun servers on port 0 and uses separate cookie jars plus real WebSocket subscriptions. Fixed engine draws, a fake cleanup clock, explicit message/predicate synchronization and a bounded training solver replace sleeps/deadline assertions. Coverage: directory/capacity, host permissions/transfer, full/started joins, initial seat projection, private pending choices, forged actors and outsider writes, malformed payloads, stale revisions **and attempts**, overlapping refresh, disconnected required input, completed mission/retry/Captain rotation, reset, idle cleanup and visual-only serving. Production is never given the test PRNG. Server tests do not claim browser UI, native-device or public-host hardening verification.

### New catalog/timer checks (not browser coverage)

The extension adds tests that select/start every catalog mission and exercise scheduled timeout broadcasts without requests, retry with fresh timers, overdue command/reset rejection before mutation, no timer restart from setup/unrelated updates, mission 19 jump then expiry broadcasts, early callback rearming, reset/stale callback fencing, idle removal and shutdown cancellation. These use an injected clock and scheduler with explicit WebSocket predicates, not sleeps or wall-clock speed assertions. The catalog loop checks startability, not every mission rule or player-count combination.

See [UI verification](ui.md) for browser coverage; the server tests do not exercise browser controls or full Missions 9–19 playthroughs.
