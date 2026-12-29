# Bomb Busters · mission table

A cooperative browser game for 2–5 guests, missions 1–19. No accounts: a display name and a cookie hold your seat.

```sh
bun install --frozen-lockfile
bun start
# Open http://127.0.0.1:3000
```

For a **trusted LAN**: `HOST=0.0.0.0 PORT=3000 bun start`, then share the host's LAN address. Each person needs a separate browser profile/device; tabs in one profile share a seat. Register a display name, create or join an open room, and let the host start. Captain normally places the first clue; eligible players explicitly choose their own initial clue unless the mission replaces setup. Mission 10 opens with no active seat after setup: everyone may claim the first turn with Snip!. Tap tiles and submit actions; keyboard controls are described in the in-page rules.

Your own screen contains private wire faces: do not screen-share it with teammates. Refresh/reconnect retains the seat via an HttpOnly cookie. Clearing cookies or 24 idle hours loses access. With `DATABASE_URL` set, rooms and seats survive restarts; without it they live only in memory. A disconnected required player must return, or anyone can leave (or the host can remove them) to end the attempt and go back to the lobby. A host who is gone for a minute is replaced by a connected player. There are no bots or automatic choices. Mission 10/19 countdowns continue during disconnects and pending choices; there is no per-seat input timeout. Host can return everyone to the lobby; retry or restart rotates Captain and redeals.

Plain HTTP exposes cookies to network observers, so host it publicly only behind HTTPS. No accounts, recovery, chat, spectators, campaigns or missions 20+. Mission 19’s timer is visual-only: 15:00 counts down to displayed 10:00, then jumps once to 05:00. Missions 16/18 flag unresolved deadlocks without inventing a pass or loss.

Mission rule objects (`src/game/missions.ts`) and equipment card objects (`src/game/equipment.ts`) supply behavior through the shared atomic engine. A browser-safe mission catalog supplies titles/descriptions; per-seat projections keep hidden cards, decks and decisions private. See [rules](docs/rules.md) for architecture, mission overrides and implementation conventions.

## Container

```sh
docker build -t bomb-busters .
docker run --rm -p 3000:3000 bomb-busters
```

Run exactly **one** container: live rooms belong to one process, even with a database.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres URL. Tables are created at startup. Omit it to keep everything in memory. |
| `PUBLIC_ORIGIN` | Exact browser-facing origin, such as `https://play.example.com`. Required behind an HTTPS proxy. |
| `CLIENT_IP_HEADER` | Header with the real client address, used for rate limits. Set it only behind a proxy that always overwrites it. |

## Deploy to Fly.io with Neon

1. Create a Neon project near your Fly region and copy its connection string.
2. In `fly.toml`, set `app`, `primary_region` and a matching `PUBLIC_ORIGIN`.
3. Then run:

```sh
fly apps create your-app-name
fly config validate
fly secrets set DATABASE_URL='postgresql://…'   # stored now, used by the deploy
fly deploy --ha=false                           # without this flag Fly may create a second machine
fly scale count 1                               # confirm there is only one
```

4. Start a game, run `fly deploy --ha=false` again, and check that the game resumes. `fly logs` should show `"persistent":true`.

## Checks and decisions

```sh
bun test
bun run typecheck
```

`TEST_DATABASE_URL=postgres://… bun test` also runs the Postgres tests, which create and drop their own databases; CI does this on every push to `main` and pull request. Isolated Chromium covered the Mission 1 multiplayer flow and selected new controls with fixtures, not full playthroughs of Missions 9–19. See [UI verification](docs/ui.md).

- [Historical missions 1–8 release verification and reproducible browser smoke](docs/release-verification.md) (unchanged prior evidence, not verification of this extension)
- [Rule adaptations and remaining rulings](docs/rules.md)
- [Server contract, security boundary and lifecycle limits](docs/server.md)
- [UI controls and layout](docs/ui.md)

Bun and development tools should come from your project/Nix environment; dependencies are pinned in `bun.lock`.
