# Bomb Busters · mission table

A private, cooperative browser playtest for 2–5 people, missions 1–19.

```sh
bun install --frozen-lockfile
bun start
# Open http://127.0.0.1:3000
```

For a **trusted LAN**: `HOST=0.0.0.0 PORT=3000 bun start`, then share the host's LAN address. Each person needs a separate browser profile/device; tabs in one profile share a seat. Register a display name, create or join an open room, and let the host start. Captain normally places the first clue; eligible players explicitly choose their own initial clue unless the mission replaces setup. Mission 10 opens with no active seat after setup: everyone may claim the first turn with Snip!. Tap tiles and submit actions; keyboard controls are described in the in-page rules.

Your own screen contains private wire faces: do not screen-share it with teammates. Refresh/reconnect retains the seat via an HttpOnly cookie. Clearing cookies, expiry or a server restart loses access; all rooms are in memory. A disconnected required player must return; there are no bots or automatic choices. Mission 10/19 countdowns continue during disconnects and pending choices; there is no per-seat input timeout. Host can return everyone to the lobby; retry or restart rotates Captain and redeals.

This is **not a public service**: plain HTTP exposes cookies to network observers. No accounts, recovery, persistence, chat, spectators, campaigns, missions 20+ or audio. Mission 19 is visual-only (no source audio): 15:00 counts down to displayed 10:00, then jumps once to 05:00. Missions 16/18 flag unresolved deadlocks without inventing a pass or loss. Public hosting/abuse resistance is outside this release.

Mission rule objects (`src/game/missions.ts`) and equipment card objects (`src/game/equipment.ts`) supply behavior through the shared atomic engine. A browser-safe mission catalog supplies titles/descriptions; per-seat projections keep hidden cards, decks and decisions private. See [rules](docs/rules.md) for architecture, mission overrides and implementation conventions.

## Checks and decisions

```sh
bun test
bun run typecheck
```

Verification: **135 Bun tests passed** and typecheck passed. Isolated Chromium covered the Mission 1 multiplayer flow and selected new controls with fixtures, not full playthroughs of Missions 9–19. See [UI verification](docs/ui.md).

- [Historical missions 1–8 release verification and reproducible browser smoke](docs/release-verification.md) (unchanged prior evidence, not verification of this extension)
- [Rule adaptations and remaining rulings](docs/rules.md)
- [Server contract, security boundary and lifecycle limits](docs/server.md)
- [UI controls and layout](docs/ui.md)

Bun and development tools should come from your project/Nix environment; dependencies are pinned in `bun.lock`.
