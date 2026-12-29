# Browser interface · Missions 1–19

## Run

Use the server startup in `docs/server.md` (`bun start`, then open its address). The server bundles `src/client/app.ts`; no client dependency or separate build is needed. The production browser imports game/protocol types and the browser-safe `src/game/mission-catalog.ts` titles/descriptions, not the private mission/card objects or engine runtime. Existing `/assets/...` visuals are referenced in place. Illegal moves use a short, locally synthesized buzz; no audio files are loaded.

The interface provides registration/name editing, open-room refresh/create/join/leave, host mission selection/start, reserved-seat presence, rules, public track/markers/validations, private own stands, hidden/public teammate stands, missions 1–19 and their special commands, twelve numbered cards plus False Bottom where eligible, mission status, public relations, and host retry/reset. Reset explicitly confirms aborting the attempt. Another browser profile is a different seat; tabs in the same profile share a seat.

The dashboard lists open rooms and accepts the six-character code shown in the lobby. Rooms are created public or private, and the host can switch in the lobby. Private rooms are never listed; join them by code or invite link. Hosts select a mission inside an open box. The debrief uses recorded actions and final stand ownership; uncut teammate faces remain private.

## Controls and privacy

- Highlighted stands indicate where to pick. Start with your own wire, then select a teammate's wire for a Dual Cut or a second matching own wire for a Solo Cut. Tap a hazard to reveal an all-hazard hand. Tab reaches eligible wire buttons, and Space or Enter activates them. No dragging or hover required.
- Initial clues and pending choices use explicit confirmation. Only the pending owner receives eligible tile controls. Others see only a waiting prompt, never options or their count.
- Hidden tiles always use `wire-back.svg`, `?`, and labels containing only position/status/public clue. Artwork and accessibility labels use faces only when supplied by the server projection. No hidden eligibility is inferred.
- On portrait screens, the hand comes before teammate stands, with actions and the public board below them. Multiple own stands share a horizontal rail with explicit previous/next stand buttons (also keyboard operable); wire rows can scroll. Collapse your hand to make more inspection room. Small-screen panels can scroll vertically. Tile selection and scroll positions survive local control redraws.
- Click a cut modifier to activate or deactivate it before selecting wires. X or Y takes two different own values. Double/Triple take two/three targets on the same stand; Super takes the entire stand from one tap. Standalone equipment uses Prepare and a separate confirmation.
- Rejected moves consume nothing. They show an error, buzz, and shake the board unless reduced motion is enabled. Server validation remains authoritative, including hidden-value-dependent Solo Cuts.
- Wire faces show their values without a printed position index; accessible labels still identify positions. Adjacent wires with a public relation share an `=` or `≠` marker. There is no public history tab. Ordinary Radar shows the latest result until the next logged action, and mission 18 shows only the current scan.

### Mission controls and public state

Mission titles/descriptions in the lobby selector and table come from the shared catalog, not a separate UI rule table. Behavior/eligibility comes from per-seat `missionRules` projections; only the server decides legality.

- **9/16:** A/B/C Number pieces show cut progress with pips and open/locked/cleared states. Completed prerequisite values stay face down; both ray keys must be allowed. Mission 9 has a server `sequence` loss rule. Mission 16 shows a deadlock warning without manufacturing a pass/loss.
- **10:** after setup there is **no active seat**, including no automatic Captain turn. Every eligible player sees **Snip! Claim turn** for the first claim. The button follows server `mayClaim`; later claims obey the consecutive-turn restriction. No claim control interrupts a pending choice or survives a terminal result.
- **11:** a red Number piece marks the hazardous blue value, with a warning token on visible hazardous blue faces only. Blue art/sorting remains unchanged; hidden teammate tiles gain no hazard hint. Reveal all-hazard hand uses the ordinary reveal command.
- **12/False Bottom:** locked equipment shows its trigger and Number cover as separate pair counters. Card 13 prepares `{ type: "equipment", card: 13 }`; it draws two new cards under server mission policy, no client cover arguments.
- **13:** setup absences use `≠` tokens labeled “At setup.” Three red-wire slots fill as the player selects distinct uncut wires across stands. The reveal button is enabled only when all three are selected; ordinary Reveal Red is unavailable. A wrong triple ends the attempt.
- **14:** Rookie role/failure warning; Stabilizer cannot be prepared or selected by the Rookie. Other seats retain normal equipment access.
- **15:** hidden equipment uses a card back and null identity, never a name or Prepare control. A four-pip counter on the public Number piece tracks the next unlock.
- **17:** Rhett’s setup picks two blue wires, then taps a negative-clue number token under the hand for each. The actual values are disabled, and both clues must be chosen before submission. Public negative clues display **≠** and accessible “not” text, not positive equality. Rhett has no shared-equipment controls but keeps personal Double Detector and private choices. Failed X or Y ray clues use the **first declared key** server-side; no extra negative-key picker exists (a convention differing from the handoff proposal).
- **18:** the original owner sees **Draw & scan** (`radarDraw`), then nomination buttons with avatars and match markers, including self. Scan results appear on the relevant stands. The nominated cutter gets ordinary cut selection with the drawn key fixed; next turn follows the original owner. Radar is visibly available/reusable but has no standalone Prepare/query action. Only current per-stand yes/no answers are displayed; prior answers are not archived in engine history, cached by the UI or reconstructed from it. The UI asks players not to recall old answers aloud. A deadlock flag warns without adding a pass or loss.
- **10/19 timers:** show a server-synchronized countdown at the top of the board using `{ deadline, serverNow }` and monotonic elapsed browser time. A 250 ms text-only update does not reset drafts or move focus. At local zero, wait for the server's result. Mission 19 is **visual-only: no source audio**, no generated cues or audio loading; start at 15:00 and jump once at displayed **10:00 → 05:00**. The future jump is not disclosed in the normal player UI. Reconnect accepts the current server deadline rather than restarting the timer.
- Result text distinguishes `timeout`, `rookie`, `sequence`, red/skull loss and victory; terminal views remove action/Prepare controls and retain host retry/reset.

### Failure-dial artwork adaptation

The supplied dial has five numbered/skull sector centers but a training attempt permits `playerCount` failures. We add a distinct **230° orange-sector warning** at `failureLimit - 1`, just before the skull; **270° is reserved for `failures >= failureLimit`**. Initial angles remain 210°/150°/90°/30° for 2/3/4/5 players, respectively. Intermediate failures advance through the existing centers, then the warning, then the skull. This preserves the supplied art/colors without implying a loss one failure early. Numeric failure text remains authoritative. Rendering regression tests cover every failure position for all four player counts. The isolated angle-only correction was verified with the client suite, full suite and typecheck; the shared browser smoke was not repeated for this correction.

## Reconnect and ordering

The HttpOnly cookie stays entirely server-managed. A reconnect recovers the session, resumes the WebSocket and retains the reserved seat. Offline seats are labeled; missing input waits without a per-seat timeout or automatic move. Mission 10/19 countdowns continue during disconnects/pending choices and can end the attempt. Browser online/pageshow recovery is supported. A server restart/expired cookie asks for registration again and does not claim to recover the lost game.

`Snapshots` merges both transports by room revision, rejects older/equal snapshots and guards late null HTTP replies with an observation counter. Explicit leave clears immediately and fences late events for the departed room. Explicit join can reopen that membership. Cross-room stale replies cannot replace a newer membership. Every action sends the current room revision and attempt; 409 recovery clears drafts, asks for review and never replays the action. Accepted table updates clear selections/modifiers, so changed positions cannot silently reuse an old selection.

## Historical G3 verification performed (preserved)

The following counts and Chromium run predate the missions 9–19 extension. They are prior evidence, not a new browser check of mission controls, countdowns or rule/card refactoring.

Using `/home/firesquid/.nix-profile/bin/bun`:

- `bun test src/client`: **14 passed, 0 failed, 109 assertions**. Pure renderer/input tests cover all standalone commands, all detector/ray/Stabilizer combinations, sole-option confirmation, public/private selection, lobby/presence/escaping, known/hidden/clued/cut views, public track/history/equipment, pending owner/observer views, both results, and overlapping HTTP/socket ordering/leave fences.
- `bun run typecheck`: **passed**.
- `bun test`: **86 passed, 0 failed, 12,357 assertions** (engine/server/client combined).
- `bun src/client/smoke.ts http://127.0.0.1:19338 http://127.0.0.1:3137`: **passed** against the existing Chromium binary launched inside a fresh adm workspace. Uses CDP without a new dependency, separate ephemeral browser contexts, actual keyboard registration and pointer/touch events, MutationObserver synchronization, and checks no browser JS exceptions. Exercises create/join/start, both explicit setup clues, hidden teammate faces, tap-arrow navigation to the second own stand, a portrait touch Dual selection/submission, and same room/attempt/seat after refresh. If the Dual succeeds it also explicitly resolves the private own-tile choice. Screenshots saved at `/tmp/bb-g3-{lobby,desktop,portrait,portrait-after}.png`, visually inspected at **1280×720 desktop** and **390×844 portrait**. Portrait overflow check passes. The harness accepts an already-running isolated debug endpoint; it closes only the ephemeral contexts it creates.

Reproduce visible isolation with `adm create`, then `adm exec ID /path/to/chrome --no-sandbox --disable-dev-shm-usage --no-first-run --disable-features=BackForwardCache --remote-debugging-port=19338 --user-data-dir=/tmp/unique-bb-profile http://127.0.0.1:3137`. Wait for its window before running the smoke command. Use a fresh private profile/debug port and destroy only that adm workspace afterward. Implementation smoke workspaces and helper server/smoke terminals were cleaned up; screenshots remain in `/tmp`. The existing implementation-host Chromium is `/nix/store/1725bkpbw6q6n2xyjd9bzww6fw9yj2ki-playwright-chromium/chrome-linux64/chrome`; paths are host-specific. `--no-sandbox` is limited to this isolated local smoke invocation, not deployment advice.

## Missions 9–19 verification

`bun test` and `bun run typecheck` pass. `src/game/missions.test.ts` covers missions 9–19 setup for 2–5 players and targeted special-rule fixtures (see `docs/rules.md`); the server suite covers the catalog and timer lifecycle.

The added `src/client/missions.test.ts` has **19 projection-fixture model/render tests** covering catalog choices, sequence/progress/deadlock display, visible hazards/privacy, covers/False Bottom serialization, hidden equipment, claims, triple-red targets, Rookie restrictions, ordered fake/negative clues, Radar owner/nominee/fixed-key/current-only display, mandatory all-hazard reveal instead of scanning, countdown formatting and terminal outcomes. The UI consumes projected `sequenceCuts`, `numberKind`, `revealAction`, role detail and equipment restrictions rather than deriving these from mission IDs. These tests do not drive a browser.

In isolated Chromium, the seeded Mission 1 multiplayer smoke passed again (desktop and portrait, with BackForwardCache disabled so navigation closes the socket). A separate fixture-backed Chromium check exercised claiming turns, selecting the red triple, submitting fake clues, activating False Bottom, scanning/nominating with Radar, and rendering the adjusted timer at portrait width. This did not play Missions 9–19 end to end against live multiplayer state.

## Historical G3 limitations and follow-up (preserved)

No native Android/iOS, real-device touch, screen-reader session, Safari/Firefox, public deployment or complete browser-played mission/every-equipment sequence is claimed. Deterministic command/renderer and existing engine/server tests cover those command/result states; G4 owns full release end-to-end result/retry verification. Browser smoke uses ordinary production draws, so it accepts either a legal success/private confirmation or failure for its ordinary cut; deterministic acceptance is in the Bun tests. Keyboard coverage includes browser form submission and native semantic controls, not an exhaustive keyboard-only whole mission.

The optional `codehygiene` check was attempted on the touched model/app but could not run because its host Python lacks NumPy (`ModuleNotFoundError: numpy`); no dependencies were added. In that historical G3 work, no engine/server, assets, package manifest, lockfile or goal checklist was modified. This is not a description of the current extension's source diff.
