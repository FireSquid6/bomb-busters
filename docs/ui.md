# Browser interface (G3)

## Run

Use the server startup in `docs/server.md` (`bun start`, then open its address). The server bundles `src/client/app.ts`; no client dependency or separate build is needed. Only types cross from the game/protocol into the production browser bundle. Existing `/assets/...` visuals are referenced in place; no audio is loaded.

The interface provides registration/name editing, open-room refresh/create/join/leave, host mission selection/start, reserved-seat presence, rules, public track/markers/validations, private own stands, hidden/public teammate stands, all commands and twelve cards, chronological history/relations, and host retry/reset. Reset explicitly confirms aborting the attempt. Another browser profile is a different seat; tabs in the same profile share a seat.

## Controls and privacy

- Tap/click tiles to toggle selection, then explicitly submit. Tab reaches controls; Space activates focused tile buttons/checkboxes; Enter submits forms. Selects use standard keyboard controls. No hover, dragging or automatic sole-option choice is required.
- Initial clues and pending choices use explicit confirmation. Only the pending owner receives eligible tile controls. Others see only a waiting prompt, never options or their count.
- Hidden tiles always use `wire-back.svg`, `?`, and labels containing only position/status/public clue. Artwork and accessibility labels use faces only when supplied by the server projection. No hidden eligibility is inferred.
- On portrait screens, your private hand and action panel remain bottom-sticky while inspecting teammates. Multiple own stands share a horizontal rail with explicit previous/next stand buttons (also keyboard operable); wire rows can scroll. Collapse your hand to make more inspection room. Small-screen panels can scroll vertically. Tile selection and scroll positions survive local control redraws.
- Equipment cards describe selection requirements; Prepare sets up the action/modifier controls. Server validation remains authoritative, including hidden-value-dependent Solo/labels/exchanges and start-of-turn timing. Rejections consume nothing. Triple/Super/X-or-Y are atomic Dual modifiers, not separate equipment commands. Super selects an entire teammate stand from one tapped tile.
- History labels include opaque wire identities plus current positions. Exchanges can shift positions; history is chronological evidence, not a claim that an old fact describes the current layout.

### Failure-dial artwork adaptation

The supplied dial has five numbered/skull sector centers but a training attempt permits `playerCount` failures. We add a distinct **230° orange-sector warning** at `failureLimit - 1`, just before the skull; **270° is reserved for `failures >= failureLimit`**. Initial angles remain 210°/150°/90°/30° for 2/3/4/5 players, respectively. Intermediate failures advance through the existing centers, then the warning, then the skull. This preserves the supplied art/colors without implying a loss one failure early. Numeric failure text remains authoritative. Rendering regression tests cover every failure position for all four player counts. The isolated angle-only correction was verified with the client suite, full suite and typecheck; the shared browser smoke was not repeated for this correction.

## Reconnect and ordering

The HttpOnly cookie stays entirely server-managed. A reconnect recovers the session, resumes the WebSocket and retains the reserved seat. Offline seats are labeled; missing input waits without a timer or automatic move. Browser online/pageshow recovery is supported. A server restart/expired cookie asks for registration again and does not claim to recover the lost game.

`Snapshots` merges both transports by room revision, rejects older/equal snapshots and guards late null HTTP replies with an observation counter. Explicit leave clears immediately and fences late events for the departed room. Explicit join can reopen that membership. Cross-room stale replies cannot replace a newer membership. Every action sends the current room revision and attempt; 409 recovery clears drafts, asks for review and never replays the action. Accepted table updates clear selections/modifiers, so changed positions cannot silently reuse an old selection.

## Verification performed

Using `/home/firesquid/.nix-profile/bin/bun`:

- `bun test src/client`: **14 passed, 0 failed, 109 assertions**. Pure renderer/input tests cover all standalone commands, all detector/ray/Stabilizer combinations, sole-option confirmation, public/private selection, lobby/presence/escaping, known/hidden/clued/cut views, public track/history/equipment, pending owner/observer views, both results, and overlapping HTTP/socket ordering/leave fences.
- `bun run typecheck`: **passed**.
- `bun test`: **86 passed, 0 failed, 12,357 assertions** (engine/server/client combined).
- `bun src/client/smoke.ts http://127.0.0.1:19338 http://127.0.0.1:3137`: **passed** against the existing Chromium binary launched inside a fresh adm workspace. Uses CDP without a new dependency, separate ephemeral browser contexts, actual keyboard registration and pointer/touch events, MutationObserver synchronization, and checks no browser JS exceptions. Exercises create/join/start, both explicit setup clues, hidden teammate faces, tap-arrow navigation to the second own stand, a portrait touch Dual selection/submission, and same room/attempt/seat after refresh. If the Dual succeeds it also explicitly resolves the private own-tile choice. Screenshots saved at `/tmp/bb-g3-{lobby,desktop,portrait,portrait-after}.png`, visually inspected at **1280×720 desktop** and **390×844 portrait**. Portrait overflow check passes. The harness accepts an already-running isolated debug endpoint; it closes only the ephemeral contexts it creates.

Reproduce visible isolation with `adm create`, then `adm exec ID /path/to/chrome --no-sandbox --disable-dev-shm-usage --no-first-run --remote-debugging-port=19338 --user-data-dir=/tmp/unique-bb-profile http://127.0.0.1:3137`. Wait for its window before running the smoke command. Use a fresh private profile/debug port and destroy only that adm workspace afterward. Implementation smoke workspaces and helper server/smoke terminals were cleaned up; screenshots remain in `/tmp`. The existing implementation-host Chromium is `/nix/store/1725bkpbw6q6n2xyjd9bzww6fw9yj2ki-playwright-chromium/chrome-linux64/chrome`; paths are host-specific. `--no-sandbox` is limited to this isolated local smoke invocation, not deployment advice.

## Limitations

No native Android/iOS, real-device touch, screen-reader session, Safari/Firefox, public deployment or complete browser-played mission/every-equipment sequence is claimed. Deterministic command/renderer and existing engine/server tests cover those command/result states; G4 owns full release end-to-end result/retry verification. Browser smoke uses ordinary production draws, so it accepts either a legal success/private confirmation or failure for its ordinary cut; deterministic acceptance is in the Bun tests. Keyboard coverage includes browser form submission and native semantic controls, not an exhaustive keyboard-only whole mission.

The optional `codehygiene` check was attempted on the touched model/app but could not run because its host Python lacks NumPy (`ModuleNotFoundError: numpy`); no dependencies were added. No engine/server, assets, package manifest, lockfile or goal checklist was modified.
