# Missions 1–19: rules and engine contract

This implementation is a fictional tabletop deduction game. Sources are `handoff/design.md`, `handoff/missions-09-19.md` and the individual mission 01–19 files; individual mission files take precedence. The conventions below describe the current code, not official clarifications of ambiguous cards. No real-world device behavior is modeled.

## Play

Two to five seats cooperate to clear every wire, including safely revealing red wires. Normally the Captain begins and turns proceed clockwise, skipping empty hands. Mission 10 uses claims; mission 18 separates turn owner from cutter. A player's hand includes both their stands. Ordinary cuts never remove or compact positions: cut tiles stay face-up in place. Red-only hands are **not** cleared automatically out of turn. At the start of that owner's turn, the owner must submit `revealRed` before taking other actions. Win only after every wire is cut or safely revealed. There is no ordinary pass. Missions 10/19 have continuous server-authoritative timers starting after setup, including during pending choices or disconnects. In mission 11, effective hazards replace red-only reveal eligibility; mission 13 replaces individual red reveals with a triple-red action.

Unless overridden by the mission, each player places one initial numbered clue on an own blue wire, Captain first clockwise (one per player, not per stand). Yellow is never an initial clue. Each stand is sorted separately by integer-tenths sorting values: blue 10–120, yellow 11–111, red 15–115. All yellow tiles match each other regardless of sorting value. Red is not a legal declared key.

- **Dual Cut:** select an owned uncut blue or yellow wire, then an uncut wire on one teammate's stand. A match cuts both selected wires without dial cost. Failure cuts neither, costs one failure, and clues the target's actual number or yellow category. The actor's intended tile is not exposed on failure. Unprotected red loses immediately. At skull, no clue or rescue follows.
- **Solo Cut:** cut every remaining tile of a key only if all remaining tiles of that key are in the actor's hand, across either stand. Two of four still-uncut blue/yellow tiles are insufficient. Red cannot be solo-cut.
- **Reveal Red:** safely reveal an all-red remaining hand on its own turn. This is not a cut and does not unlock equipment.
- A first blue pair unlocks matching numbered equipment. All four cut copies validate that number. Four-wire Solo Cut both unlocks and validates. Used equipment stays used.
- The skull is reached after `playerCount` ordinary failures (2, 3, 4 or 5). A correct cut never advances it. Rewinder clamps at the initial position.

The activity log used for scoring normally retains legal declarations, clues, cut identities, equipment facts, ordinary card-8 Radar answers, exchange positions and outcomes. The UI has no chronological history tab; ordinary Radar shows its result until the next logged action. Mission 18 is different: `radarDraw` records only the scan event, not its value/answers; only the current scan is projected. The UI shows only the current scan. It never records a failed actor's own tile or private choice candidates. Previous facts remain historical after a swap or cut, not claims about current ownership.

## Mission setup

Each listed blue value has four copies. Unless restricted below, special pools are 11 distinct yellow/red sorting values. Markers reveal candidate values but not ownership. Uncertain draws show every candidate as possible and secretly include only the stated subset; discarded identities are not exposed or retained in the state.

| Mission | Blue values | Red included / candidates | Yellow included / candidates | Equipment |
| --- | --- | --- | --- | --- |
| 1 | 1–6 | 0 / 0 | 0 / 0 | none |
| 2 | 1–8 | 0 / 0 | 2 / 2, yellow 1.1–7.1 | none |
| 3 | 1–10 | 1 / 1, red 1.5–9.5 | 0 / 0 | exclude 11 and 12 |
| 4 | 1–12 | 1 / 1 | 2 / 2; **two seats: 4 / 4** | numbered 1–12 |
| 5 | 1–12 | 1 / 1; **two seats: 2 / 2** | 2 / 3 | numbered 1–12 |
| 6 | 1–12 | 1 / 1; **two seats: 2 / 2** | 4 / 4 | numbered 1–12 |
| 7 | 1–12 | 1 / 2; **two seats: 1 / 3** | 0 / 0 | numbered 1–12 |
| 8 | 1–12 | 1 / 2; **two seats: 1 / 3** | 2 / 3; **two seats: 4 / 4** | numbered 1–12 |

Two seats each own two stands; three seats give the Captain two stands and others one; four/five seats own one each. Cards are shuffled and dealt round-robin across stands, starting with the Captain. Stands are ordered Captain's stand(s), then each clockwise player's stand(s). This specifies who receives the extra tile(s) when division is uneven. Every stand is sorted independently, with stable ordering for equal values. Equipment is normally randomly selected, one card per seat, initially locked; the unused equipment deck stays server-side for False Bottom. Every character has one independent Double Detector use per attempt.

### Missions 9–19 setup

All use blue 1–12 (48 tiles). Counts below are included/candidates; a single count means definite. Number cards are a separately shuffled 1–12 deck. From mission 9, yellow missions include False Bottom (#13); no-yellow missions exclude it. Mission 18 replaces equipment entirely.

| Mission | Red (3–5 seats; 2 seats if different) | Yellow (3–5 seats; 2 seats if different) | Override |
| --- | --- | --- | --- |
| 9 | 1; **2** | 2; **4** | Three public Number cards, pair sequence gates. |
| 10 | 1 | 4 | No Coffee (#11); free-order claims; 15-minute timer, **12 for two seats**. |
| 11 | 0 | 2; **4** | One public hazardous blue value; two-seat Captain skips initial clue. |
| 12 | 1; **2** | 4 | Public Number cover on each equipment card. |
| 13 | 3 | 0 | Reds dealt separately; random setup clues; two-seat Captain skips clue. |
| 14 | 2; **3** | 2/3; **4** | Captain is the Rookie. |
| 15 | 1/3; **2/3** | 0 | Hidden equipment, public current Number card. |
| 16 | 1; **2** | 2/3; **4** | Three public Number cards, four-cut sequence gates. |
| 17 | 2/3; **3** | 0 | Captain is Rhett Herrings; two negative setup clues. |
| 18 | 2; **3** | 0 | Only reusable, available Radar (#8); no initial clues. |
| 19 | 1 | 2/3 | Visual-only special countdown; same setup for two seats. |

### Extension behavior and conventions

- **9 / 16 — sequence:** B requires two actual A cuts in mission 9, four in mission 16; C additionally requires the corresponding B threshold. Other values remain free. Completed prerequisite cards are projected face down (`null`), retaining their values only server-side. Both X or Y declarations must be allowed. Mission 9 checks an active hand containing only blocked non-red values on a submitted main cut and ends it with `sequence` loss. Mission 16 flags that deadlock but does **not** import mission 9's loss or invent a pass.
- **10 — free order:** after setup `activePlayerId` is the empty string, with no active seat. Everyone with a nonempty hand is eligible to claim the **first** turn using `claimTurn`; Captain has no first-turn privilege. After each fully resolved turn, clear the active seat again. The first valid atomic claim wins. No claims during pending resolution; with 3+ seats, the previous actor cannot claim again while another nonempty player remains. Two-seat games permit consecutive turns.
- **11 — effective hazards:** the four blue tiles of the public Number value remain blue, sorted and drawn as blue, but resolve as hazards. Declaring that value is rejected; an all-hazard remaining hand may safely reveal on its owner's turn. Reveals never count toward equipment or validation. Ordinary hazard protection and blue setup-clue eligibility remain the documented conservative conventions, not a resolved physical-card interaction.
- **12 — covers:** require both the card's normal trigger pair and its Number-cover pair, in either order; identical values need only one pair. Remove satisfied covers immediately. False Bottom's two new cards receive unused Number covers and are immediately checked against historical actual cut counts for both requirements. At most seven covers are needed with five seats and one False Bottom, so the 12-card Number deck does not exhaust under current rules.
- **13 — red assignment and action:** one red goes to each of the first three players clockwise from Captain; with two seats, Captain receives two (one per stand), the other seat one. Blue dealing is independent. Each eligible player's random Number clue is placed on a matching blue tile, or shown as absence **at setup**, not permanent absence after exchanges. `tripleRed` selects exactly three distinct uncut tiles across any stands, including own; one wrong selection loses immediately. Correct selection safely reveals all three, not cuts. It replaces ordinary Reveal Red and is mandatory for an active all-red hand.
- **14 — Rookie:** Captain's failed Dual Cut (including detector variants) ends the attempt with `rookie` before ordinary failure penalties/clues. Captain cannot activate Stabilizer, standalone or as a modifier.
- **15 — hidden cards:** identities project as `card: null` until unlocked. Completing the current Number's four cuts reveals the first hidden equipment slot and makes it available, ignoring printed triggers. Advance the Number deck, skipping already-completed values without extra rewards. If all equipment is visible, completion grants no more equipment.
- **17 — negative clues:** Rhett chooses two distinct own non-red (here blue) tiles and two numbered values unequal to their respective faces. Negative polarity means only “not this value”; swaps preserve it. Failed guesses targeting Rhett produce negative rather than actual-value clues. For a failed X or Y ray, including a detector ray, the current implementation deterministically uses the **first declared key** (`keys[0]`); no extra negative-key input is accepted. This replaces the handoff's proposed chosen-key convention. Rhett cannot activate shared equipment, but can participate in others' effects and still use the personal Double Detector.
- **18 — scan and nominate:** the original turn owner invokes `radarDraw` to draw a Number and use the reusable Radar; no arbitrary standalone card-8 query is allowed. Radar stays available and is never consumed. Current yes/no answers are per stand. The owner then `nominate`s any nonempty player, including themselves; that player must cut the drawn value using ordinary Solo/Dual rules (personal Double Detector remains available). After resolution, clockwise order resumes from the **original owner**, not the cutter. An all-red owner reveals instead of scanning. Completed values leave both draw/recyclable piles; unresolved spent values are shuffled back when the draw pile empties. Current scan answers clear after the turn and are **not archived** in history. Ordinary action history remains visible, with prior Radar scans omitted. Do not recall previous answers aloud. A nominee lacking the drawn value is flagged as deadlocked; this warning is not an exhaustive legal-action solver. No automatic pass or deadlock loss is invented.
- **19 — visual timer only:** no source audio is available and no audio is loaded/generated. Start at 15:00 after setup; at five elapsed minutes (displayed remaining **10:00**), jump once to **05:00**. Expiry is ten elapsed minutes after start. This is the chosen interpretation of the ambiguous handoff trigger, not an elapsed-ten-minute trigger or a configurable UI option. The future jump is not projected to players; reconnect/rerender does not restart it, retry does. Victory acknowledges unlocking the tabletop Missions 20–30 box; those missions and campaign progression are not implemented.

**Timer ordering:** `advanceClock` applies a due jump/expiry before a server command is validated/mutated; at or after the deadline, a not-yet-won attempt loses with `timeout`, even during a private choice. An already-terminal win/loss is not overwritten. Scheduled transitions broadcast without incoming requests. Missions 16/18 deadlocks remain unresolved rules questions, not added end conditions.

## Detectors and priority

Double Detector consumes the character ability and selects two distinct uncut tiles on **one** teammate stand. Triple Detector selects three; Super Detector selects every uncut tile on that stand. At least one match succeeds; red nonmatches do not override a correct match. The owner privately chooses a matching target. The actor's preselected matching wire is then cut; declaration-only commands prompt the actor instead. Only the chosen pair becomes public.

A failed detector costs exactly one failure, not one per target. If any non-red targets exist, the owner privately chooses one of them for a clue. With only red targets, lose unless protected. Ability/equipment uses are consumed even on failure. Batteries can restore character abilities, never equipment.

Commands are atomic. Validation completes before the accepted next state is returned; a rejected command leaves the original state untouched. Resolution priority is:

1. Check seat, revision, phase, ownership, public target constraints, owned declarations and modifier availability.
2. Consume modifiers and publish the declaration, **not** the actor's tile position.
3. Prefer any correct target over nonmatching red; ask the target owner privately if a detector was used.
4. On success, use the preselected own wire for the matching key (or ask the actor privately if none was sent), then cut the pair, unlock equipment, validate and check victory.
5. On failure, apply red/skull termination first. Otherwise apply the permitted clue (owner choice for detectors), then finish the turn.
6. Advance clockwise to a nonempty hand, retaining red-only hands for their own reveal turn.

Every successful declaration-only Dual Cut prompts the actor, **even if only one tile is eligible**. A Dual Cut with preselected wires uses the selected match regardless of how many other copies the actor holds. Every nonterminal detector resolution with an eligible target/clue prompts its owner, **even if only one tile is eligible**. Clients must not auto-submit sole options publicly or announce private option counts. No other command, including equipment, can interrupt a pending choice. A missing player blocks choice resolution; no per-seat timeout or bot chooses for them. Mission 10/19 timers continue and can terminate the attempt while waiting.

## Equipment cards

Available equipment is shared, normally one use per attempt. Cards 1–12 normally use their number as the blue-pair unlock trigger; False Bottom (#13) uses yellow. Mission 12 adds covers, mission 15 replaces triggers, and mission 18 has only reusable Radar. Between commands, any seated player (including one with an empty hand) may use an any-time card, except an active red-only player must first reveal their red hand. No equipment works in setup, after termination, or during pending resolution.

| # | Card | Engine behavior |
| --- | --- | --- |
| 1 | Label ≠ | Two neighboring positions on user's stand, different matching categories, at most one already cut. |
| 2 | Walkie-Talkies | User privately commits one own uncut tile; teammate privately chooses one own uncut tile. Exchange and stably insert into the same stands they came from. Source/destination positions and IDs become public, never hidden faces. |
| 3 | Triple Detector | Atomic modifier of actor's Dual Cut; exactly three targets, blue declarations only. |
| 4 | Post-It | Public numbered clue on an own uncut blue tile. |
| 5 | Super Detector | Atomic modifier of actor's Dual Cut; all uncut targets on one stand, blue declarations only. |
| 6 | Rewinder | Reduce failures by one, clamped at zero. Cannot rescue a terminal attempt. |
| 7 | Emergency Batteries | Restore one or two **used** character abilities; invalid/unused selections reject the whole transaction. |
| 8 | General Radar | Declare 1–12. Public yes/no per stand for presence of an uncut blue tile of that value. |
| 9 | Stabilizer | Arm at the start of actor's turn, or include atomically with its first Dual Cut. No dial advance or red loss for that cut; ordinary wrong targets still receive a clue. |
| 10 | X or Y ray | Atomic Dual Cut modifier; two distinct owned keys, either may match. Yellow permitted except with Triple/Super. Can combine with one detector. |
| 11 | Coffee Mug | Actor skips to another chosen nonempty player; clockwise order resumes from that player. Not allowed while Stabilizer is armed. |
| 12 | Label = | Like #1, but identical matching categories; any two yellow or any two red count equal. |
| 13 | False Bottom | Unlock on first yellow pair in eligible missions 9–19. Draw two unused equipment cards; apply mission attachment rules and immediately check historical cut counts. |

## Documented rulings and limits

- Double Detector permits yellow by default; `rules.doubleDetectorYellow: false` is a setup switch for a future clean-source clarification. Triple/Super require **both** declarations blue when combined with ray.
- Only one detector modifier is permitted. Ray may combine with it; arbitrary target-count stacking is not supported.
- Failed detectors with any non-red target clue only a non-red target. This generalizes the photographed Double Detector exception to Triple/Super. All-red failed detectors lose unless protected.
- A protected single red is publicly recorded, left uncut and receives no fabricated numbered/yellow token. Protected all-red detector targets likewise remain uncut with no clue. No red decimal is published by this event.
- Stabilizer must precede any equipment command made by the actor that turn (or be included with their first Dual Cut). Other players' between-command equipment does not close that actor's start window. Once armed, it commits the actor to the ensuing Dual Cut, not Solo/Coffee. If a subsequent swap leaves that actor all-red, the mandatory safe reveal takes priority and the unused protection expires.
- Any-time equipment is restricted to between-command/pre-action windows, not pending-choice interrupts. This avoids unspecified interrupt priority in the physical rules.
- Walkie-Talkies carries public clues and wire IDs with the tile. It removes a relation when the two IDs cease being adjacent on one stand; old relation history remains. Cut tiles remain in place but can shift index when a swapped wire is inserted before them; ordinary cuts never shift indexes.
- Labels use the user's stand and literal adjacent positions, including cut positions, without bridging gaps. Both-cut pairs are disallowed (the wording permits one cut tile).
- Duplicate clues retain their metadata. Digital clues do not exhaust a physical numbered/yellow token pool; no scarcity rule was supplied.
- Missions 1–8 retain only their original numbered equipment pools; False Bottom begins with eligible yellow missions from 9. No missions 20+, campaigns, chat, bots, persistence or general pass are implemented.
- Discussion restrictions rely on player compliance. The engine provides no chat. Owners can remember their own previously seen faces; these are not repeated as new public information unless a legal action reveals them.
- Rules fidelity is limited by the photographed detector wording and listed source ambiguities; these defaults are adaptations, not claims of a verified physical edition.

## Rule/card object architecture

- `src/game/mission-config.ts`: public, seat-count-dependent wire quantities and equipment pools, shared by the lobby mission cards and game setup.
- `src/game/missions.ts`: private mission-rule objects keyed 1–19, accessed through `missionRules`. They supply optional setup, initial-clue, hazard, allowed-key, failure, equipment attachment/unlock, clue-polarity, actor/turn, special-action, clock and projection hooks. Mission-specific state/decks live in authoritative `GameState.missionState`, `equipmentDeck` and `timer`.
- `src/game/equipment.ts`: card objects keyed 1–13, with `unlockKey` and standalone `activate` or atomic Dual `applyDual` effects. The engine binds an `EquipmentContext` for checked use, clues, recording, turn changes and drawing; mission policy remains in mission hooks, not generic card effects. `radarAnswers` is reused by ordinary Radar and mission 18.
- `src/game/rules-core.ts`: shared validation, hand/location/matching, actual-cut counts, clue polarity, history, loss and shuffle helpers. `setup.ts` deals then invokes mission hooks; `engine.ts` coordinates cloned atomic transitions, pending choices and bookkeeping.
- `src/game/view.ts`: per-seat allowlist plus mission projections; hidden equipment becomes `null`, hidden sequence values stay hidden, and timers expose only current deadline/server time, never future jump state or decks.
- `src/game/mission-catalog.ts`: browser-safe titles, descriptions and briefing copy shared by UI and server mission selection. The browser imports the catalog, public setup quantities and game/protocol types, not the engine or mission/card runtime.

## Typed integration API

Import from `src/game/index.ts`:

```ts
createGame({ mission, playerIds, seed?, random?, captainId?, now?, rules? }): GameState
retryGame(previous, source: number | (() => number), mission?, now?): GameState
missionConfig(mission, playerCount): MissionConfig
parseCommand(input: unknown): Command | null
applyCommand(state, seatId, input: unknown, expectedRevision?, now?, random?): CommandResult
advanceClock(state, now): GameState
projectView(state, seatId, now?): GameView | null
missionCatalog // public array of { id, title, description, extraRules, specialSetup? }
```

`createGame` accepts missions 1–19 and 2–5 unique nonempty player IDs. Supply **exactly one** randomness mode: `seed: safeInteger` for deterministic tests/replays, or `random: () => number` for fresh independent production draws in [0, 1). Invalid/both/missing random sources reject setup. Production **must inject a cryptographic random source** (provided by the server runtime), not use a small deterministic seed or `Math.random`: observable deals/markers/own faces must not narrow hidden state to a small replayable seed space. No seed or random source is retained in state/views. A Captain is randomly chosen from that source if omitted. Seat order is the input order. `retryGame` takes a fresh draw function in production or a seed number in tests, rotates Captain clockwise and resets **all** attempt state; it optionally selects a different supported mission. Callers own host permission, retry/start timing, lobby capacity and session management. The exported seeded helper is for tests/replays, never production deals or credentials.

**Never serialize `GameState` or command internals to a client or public log.** `GameState` is trusted server-only data. Return `projectView` separately for each authenticated seat, using session-derived seat identity (not an actor ID in a client command). Invalid seats return `null`. A view is a detached allowlist copy: own faces, public faces, positions, clues, markers, equipment, turn, dial, relations, history and outcomes. Hidden uncut faces have no `face` field. A clued teammate tile still has no face. No config draw internals, seed, discarded identities or hidden legal-action hints appear.

Views may include `missionRules`: public Number/sequence progress and blocked keys, roles, setup absence, claim eligibility, equipment restrictions, current Radar and `{ deadline, serverNow }` timer. UI-facing metadata includes `numberKind`, `sequenceCuts`, role detail and `revealAction` so generic controls need not infer behavior from mission numbers. Hidden faces do not gain hazard annotations. Clues carry optional `negative: true`; equipment may have `cover`, `reusable`, or `card: null`. `activePlayerId: ""` means awaiting a mission-10 claim, not a seat ID.

`pending` is public only as `{ ownerId }`; its owner alone also receives `options: string[]`. The same generic choose-one control suffices for target, actor, clue and exchange choices. Do not expose server-only pending `kind`, selected target, initiating exchange choice or option lists to other seats. Public history is already sanitized by the engine.

Every accepted command returns `{ ok: true, state: nextState }` with revision incremented once. Invalid shape, turn, choice, hidden-value-dependent own action, stale revision or unavailable card returns exactly `{ ok: false, error: "invalid-command" }`, without changing the original. Server callers **must** pass their validated request revision as `expectedRevision`; the optional default is for direct local use, not a stale-action protection at the transport boundary. A JSON envelope should be validated by the server before this call. Never send the returned authoritative state to the caller; project again. Unexpected programming errors throw rather than being disguised as rule rejection.

Clock arguments are trusted milliseconds, defaulting to `Date.now()` where optional. A server must store `advanceClock`'s returned state and publish a due transition before accepting an action; it returns the same object if nothing is due. `applyCommand` rejects when a clock transition is overdue rather than hiding a clock mutation in a rejected result. Its optional trusted random source supplies mission-18 recycling; production server injects fresh draws, tests may inject deterministic ones. Reconnect projections do not restart timers.

### Command shapes

Keys are integers 1–12 or `"yellow"`. Tile IDs are opaque per-attempt IDs, not faces.

```ts
{ type: "clue", wireId }                 // ordinary initial clue, eligible seat order
{ type: "claimTurn" }                    // mission 10, including the first turn
{ type: "tripleRed", wireIds: [a,b,c] }   // mission 13, any stands
{ type: "fakeClues", wireIds: [a,b], values: [first,second] } // mission 17 setup
{ type: "radarDraw" }                    // mission 18 turn owner; draws AND scans
{ type: "nominate", playerId }           // mission 18, including self
{ type: "dual", keys: [key], targets: [wireId] } // optional ownWireIds: one matching own wire per key, in key order
{ type: "dual", keys: [key], targets: [a,b], detector: "double" }
{ type: "dual", keys: [key], targets: [a,b,c], detector: "triple" }
{ type: "dual", keys: [key], targets: allUncutIdsOnOneStand, detector: "super" }
// Dual accepts ray:true (exactly two keys) and/or stabilizer:true;
// detector may be combined with these in the same atomic declaration.
{ type: "choose", wireId }               // only the pending owner
{ type: "solo", key }
{ type: "revealRed" }
{ type: "equipment", card: 1 | 12, wireIds: [a,b] }
{ type: "equipment", card: 2, wireId, teammateId }
{ type: "equipment", card: 4, wireId }
{ type: "equipment", card: 6 | 9 | 13 }
{ type: "equipment", card: 7, playerIds: [one] /* or [one,two] */ }
{ type: "equipment", card: 8, value: 1 /* through 12 */ }
{ type: "equipment", card: 11, playerId }
```

Cards 3/5/10 are declared only through Dual modifiers, never as standalone `equipment` commands. Surplus properties, duplicate ID/key list entries, invalid categories, noninteger/out-of-range values and malformed arrays reject at the JSON boundary. The two `fakeClues.values` may coincide if each is unequal to its own tile. Modifier validation failure rolls back **all** prior tentative consumption.

## Deterministic verification

From the repository root:

```sh
bun test src/game
tsc --noEmit --strict --target ES2022 --module ESNext --moduleResolution bundler src/game/index.ts
```

The existing engine suite covers **missions 1–8 × 2–5 players**, exact overrides, sorting, IDs, markers, chronological initial clues, stable slots, all cut variants, all twelve original cards, combined detector/ray behavior, protected red, prompt confidentiality, malformed/stale/unauthorized commands, rollback, retry resets and complete scripted training attempts. It uses fixed seeds and explicit resolution, no wall-clock deadlines, sleeps or probabilistic assertions. Small hand fixtures mutate authoritative state **in tests only** to exercise precise branches; production commands never accept state or fixture mutations.

The new `src/game/missions.test.ts` adds missions **9–19 × 2–5 players** setup counts/pools and targeted engine cases for sequence/ray gates and deadlocks, claims/timers, effective hazards, cover/False Bottom checks, red distribution/triples, Rookie failure, hidden equipment/Number skips, Rhett negative ray clues/swaps, Radar recycling/owner rotation/current-only answers, and mission 19 jump/late expiry/retry. These are deterministic engine fixtures, not exhaustive special-rule combinations or complete browser playthroughs.

Run `bun test` and `bun run typecheck` to verify the engine and its consumers. See [UI verification](ui.md) for the scope of browser checks; `docs/release-verification.md` remains the historical release record, not a sign-off on full Missions 9–19 playthroughs.
