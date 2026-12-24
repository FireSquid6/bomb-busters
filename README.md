# Bomb Busters · training table

A private, cooperative browser playtest for 2–5 people, missions 1–8.

```sh
bun install --frozen-lockfile
bun start
# Open http://127.0.0.1:3000
```

For a **trusted LAN**: `HOST=0.0.0.0 PORT=3000 bun start`, then share the host's LAN address. Each person needs a separate browser profile/device; tabs in one profile share a seat. Register a display name, create or join an open room, and let the host start. Captain places the first clue; everyone must explicitly choose their own initial clue. Tap tiles and submit actions; keyboard controls are described in the in-page rules.

Your own screen contains private wire faces: do not screen-share it with teammates. Refresh/reconnect retains the seat via an HttpOnly cookie. Clearing cookies, expiry or a server restart loses access; all rooms are in memory. A disconnected required player must return; there are no bots, timeouts or automatic choices. Host can return everyone to the lobby; retry or restart rotates Captain and redeals.

This is **not a public service**: plain HTTP exposes cookies to network observers. No accounts, recovery, persistence, chat, spectators, campaigns, missions 9–19 or audio. Public hosting/abuse resistance is outside this release.

## Checks and decisions

```sh
bun test
bun run typecheck
```

- [Release verification and reproducible browser smoke](docs/release-verification.md)
- [Rule adaptations and remaining rulings](docs/rules.md)
- [Server contract, security boundary and lifecycle limits](docs/server.md)
- [UI controls and layout](docs/ui.md)

Bun and development tools should come from your project/Nix environment; dependencies are pinned in `bun.lock`.
