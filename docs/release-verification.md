# Release verification · missions 1–8

## Recorded checks

On the implementation Linux host, Bun 1.3.3 / TypeScript 5.9.3:

```sh
/home/firesquid/.nix-profile/bin/bun test
/home/firesquid/.nix-profile/bin/bun run typecheck
```

Result: **86 passed, 0 failed, 12,357 `expect()` calls across 3 files**; typecheck exit 0. These are engine, authoritative HTTP/WebSocket server integration, and client model/render tests. They cover missions 1–8, 2–5-player setup, equipment, pending choices, hidden-data projection, stale/unauthorized actions, continuity, lifecycle and assets. This count is not 86 browser tests.

One additional release smoke passed in **two separate Chromium browser contexts**, not shared-cookie tabs: host at **1280×720**, teammate at **390×844** with touch emulation. Chrome for Testing 156.0.8078.4 ran through `adm` 0.1.0 in a newly created isolated Wayland workspace.

Browser evidence:

- Keyboard name registration; create room, refresh directory, join and start mission 1.
- Two explicit initial clues, Captain first.
- Two actual touch-selected/submitted Dual Cuts with keyboard declarations. Each deliberately mismatches a **public clue** with an owned number; two failures reach the skull and visible lost result. No hidden teammate face is needed to choose actions.
- Retry creates attempt 2, rotates Captain and clears failures, clues, history and tile status.
- Teammate navigation away produces visible offline/seat-reserved presence. Return reconnects the same room, seat, attempt, Captain and gameplay revision. Host reload likewise preserves identity/gameplay.
- Real browser reset confirmation is accepted; both seats return to lobby; start creates attempt 3, rotates Captain again and starts clean.
- **12 per-seat privacy checks** (six checkpoints × two seats): read-only HTTP projections omit hidden faces/color/sortKey, and all uncut teammate DOM tiles retain back artwork, `?` values and non-Known accessible labels. Checkpoints: clues, each failure including result, retry, reconnect/reload, reset/start. The deterministic suite independently checks WebSocket projection/private pending options.
- Portrait own-stand touch arrows work; no document-wide horizontal overflow. **0 captured JavaScript runtime exceptions**.

Screenshots captured by CDP and visually inspected: `/tmp/bb-g4-{lobby,desktop,portrait,result,reconnected}.png`. These are local, ephemeral artifacts, not committed assets. Desktop shows separate private/teammate zones; portrait shows the private hand and controls, hidden teammate backs, terminal result and clean attempt 3. An additional adm workspace screenshot was used to diagnose browser navigation, not as final layout evidence. The owned workspace was destroyed, test terminals removed, and no matching test server/Chromium processes remained; logs are `/tmp/bb-g4-adm.log` and `/tmp/bb-g4-tests.log`.

## Reproduce the browser smoke

Run from the checkout root. Requires the existing Bun, adm and Chromium; **no new project dependencies**. On this host the exact binaries and driver paths were:

```sh
BUN=/home/firesquid/.nix-profile/bin/bun
ADM=/home/firesquid/.nix-profile/bin/adm
CHROME=/nix/store/1725bkpbw6q6n2xyjd9bzww6fw9yj2ki-playwright-chromium/chrome-linux64/chrome
MESA=/nix/store/457mqa9dsvw9cnmi6pr06zjy1ib0iic4-mesa-26.2.5
$ADM create
# Retain the returned id/directory. Recorded workspace: s-S2G8Y9.
ID=<returned-id>
DIR=<returned-directory>
$ADM exec "$ID" sh -c 'cd /home/firesquid/source/bomb-busters && exec /home/firesquid/.nix-profile/bin/bun src/client/smoke-server.ts'
$ADM logs "$ID"
# Require: "Seeded release verification only: http://127.0.0.1:3137/"
$ADM exec "$ID" env GBM_BACKENDS_PATH="$MESA/lib/gbm" LIBGL_DRIVERS_PATH="$MESA/lib/dri" \
  "$CHROME" --ozone-platform=wayland --no-sandbox --disable-gpu \
  --disable-dev-shm-usage --no-first-run --no-default-browser-check \
  --disable-features=BackForwardCache \
  --remote-debugging-address=127.0.0.1 --remote-debugging-port=19338 \
  --user-data-dir="$DIR/chromium" about:blank
# Launch is not readiness or success. Check the actual debugging endpoint:
curl --fail http://127.0.0.1:19338/json/version
$BUN src/client/smoke.ts http://127.0.0.1:19338 http://127.0.0.1:3137
# Require the PASS summary and exit 0; inspect screenshot files above.
$ADM destroy "$ID"
```

Use a fresh server process for each smoke: its existing trusted `startServer({random})` seam receives `seededRandom(42)` only in **`src/client/smoke-server.ts`**, bound to loopback port 3137. Restart it before repeating the script. No seed/configuration endpoint, test route, hidden state dump or browser game-engine import is added. Production `bun start` still uses independent crypto draws; never use the test server for real play. The server already refuses `.ts` source serving. The harness issues no HTTP writes itself: browser keyboard/touch/mouse input performs all mutations; snapshot fetches are read-only. Browser contexts are disposed in `finally`.

The recorded Chromium used unique `/tmp/bb-g4-*` profile directories rather than `$DIR/chromium`; placing the profile in the returned workspace is preferable for automatic cleanup. Debugging must remain loopback-only: CDP grants full browser control. `--no-sandbox` was needed for this isolated test launch, not recommended for normal browsing; adm is display isolation, not a security sandbox. Driver paths are host-specific. `--no-first-run` avoids Chromium onboarding; Mesa paths avoid missing `/run/opengl-driver`. BackForwardCache is disabled **only in this browser launch** so navigation reliably destroys the old page/socket for the disconnect check; with default Chromium BFCache, navigating away can keep the seat connected.

Waits observe DOM mutations and authoritative rendered state, not sleeps or speed assertions. A stalled test is not a pass; examine `adm logs`, actual process completion and browser state. Preliminary runs exposed only harness assumptions (extra history records and BFCache socket retention); neither required production edits. The optional codehygiene readability tool could not run because Python NumPy is absent; no dependency was installed to satisfy it.

## Release boundaries and rulings

See [README](../README.md) for local/trusted-LAN startup, [server contract](server.md) for cookie security/limits and [rules](rules.md) for all adaptations. Important operational rulings: explicit private choices even for one option; no action interrupts pending input; disconnected required players wait indefinitely; reset aborts and preserves seats; retry/reset-start rotate Captain unless membership changed; all state is in memory. HTTP is trusted-LAN only; cookie possession is a seat capability, not authentication. Keep private hands/screens private.

This smoke deliberately covers a **loss**, not a browser-played victory, and mission 1 only; victory, missions 2–8, all equipment and 3–5-player behavior are deterministic test coverage, not full browser walkthroughs. No Safari/Firefox, real network-outage/backoff simulation, exhaustive keyboard/accessibility audit, native Android/iOS, real touch hardware, public hosting, load/abuse resistance or persistent recovery claims. Portrait Chromium emulation is **not native-phone verification**. No bots, campaigns, missions 9–19, music or other audio are added.
