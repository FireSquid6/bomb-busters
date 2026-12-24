# Training rules and engine contract

This implementation is a fictional tabletop deduction game. `handoff/design.md` and the individual mission 01–08 files are the source; mission files take precedence. No real-world device behavior is modeled.

## Play

Two to five seats cooperate to clear every wire, including safely revealing red wires. The Captain begins; turns proceed clockwise, skipping empty hands. A player's hand includes both their stands. Ordinary cuts never remove or compact positions: cut tiles stay face-up in place. Red-only hands are **not** cleared automatically out of turn. At the start of that owner's turn, the owner must submit `revealRed` before taking other actions. Win only after every wire is cut or safely revealed. There is no ordinary pass or gameplay timer.

Each player places one initial numbered clue on an own blue wire, Captain first clockwise (one per player, not per stand). Yellow is never an initial clue. Each stand is sorted separately by integer-tenths sorting values: blue 10–120, yellow 11–111, red 15–115. All yellow tiles match each other regardless of sorting value. Red is not a legal declared key.

- **Dual Cut:** declare an owned uncut blue value or yellow, and select an uncut tile on one teammate's stand. Success cuts that target and one matching own tile, without dial cost. Failure cuts neither, costs one failure, and clues the target's actual number or yellow category. The actor's intended tile is not exposed on failure. Unprotected red loses immediately. At skull, no clue or rescue follows.
- **Solo Cut:** cut every remaining tile of a key only if all remaining tiles of that key are in the actor's hand, across either stand. Two of four still-uncut blue/yellow tiles are insufficient. Red cannot be solo-cut.
- **Reveal Red:** safely reveal an all-red remaining hand on its own turn. This is not a cut and does not unlock equipment.
- A first blue pair unlocks matching numbered equipment. All four cut copies validate that number. Four-wire Solo Cut both unlocks and validates. Used equipment stays used.
- The skull is reached after `playerCount` ordinary failures (2, 3, 4 or 5). A correct cut never advances it. Rewinder clamps at the initial position.

The public chronological history retains legal declarations, clues, cut identities, equipment facts, radar answers, exchange positions and outcomes. It never records a failed actor's own tile or private choice candidates. Previous facts remain historical after a swap or cut, not claims about current ownership.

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

Two seats each own two stands; three seats give the Captain two stands and others one; four/five seats own one each. Cards are shuffled and dealt round-robin across stands, starting with the Captain. Stands are ordered Captain's stand(s), then each clockwise player's stand(s). This specifies who receives the extra tile(s) when division is uneven. Every stand is sorted independently, with stable ordering for equal values. Equipment is randomly selected, one card per seat, initially locked. Every character has one independent Double Detector use per attempt.

## Detectors and priority

Double Detector consumes the character ability and selects two distinct uncut tiles on **one** teammate stand. Triple Detector selects three; Super Detector selects every uncut tile on that stand. At least one match succeeds; red nonmatches do not override a correct match. The owner privately chooses a matching target. The actor then privately chooses an own matching tile. Only the chosen pair becomes public.

A failed detector costs exactly one failure, not one per target. If any non-red targets exist, the owner privately chooses one of them for a clue. With only red targets, lose unless protected. Ability/equipment uses are consumed even on failure. Batteries can restore character abilities, never equipment.

Commands are atomic. Validation completes before the accepted next state is returned; a rejected command leaves the original state untouched. Resolution priority is:

1. Check seat, revision, phase, ownership, public target constraints, owned declarations and modifier availability.
2. Consume modifiers and publish the declaration, **not** the actor's tile position.
3. Prefer any correct target over nonmatching red; ask the target owner privately if a detector was used.
4. On success, ask the actor privately for the matching own tile, then cut the pair, unlock equipment, validate and check victory.
5. On failure, apply red/skull termination first. Otherwise apply the permitted clue (owner choice for detectors), then finish the turn.
6. Advance clockwise to a nonempty hand, retaining red-only hands for their own reveal turn.

Every successful Dual Cut prompts the actor, **even if only one tile is eligible**. Every nonterminal detector resolution with an eligible target/clue prompts its owner, **even if only one tile is eligible**. Otherwise observers could infer multiple matching targets or own copies merely from whether a prompt appeared. Clients must not auto-submit sole options publicly or announce private option counts. No other command, including equipment, can interrupt a pending choice. A missing player pauses resolution indefinitely; no timeout or bot chooses for them.

## The twelve numbered cards

Available equipment is shared, one use per attempt. A card's number is its blue-pair unlock trigger. Between commands, any seated player (including one with an empty hand) may use an any-time card, except an active red-only player must first reveal their red hand. No equipment works in setup, after termination, or during pending resolution.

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
- False Bottom is excluded: the photographed set has thirteen visible cards but training uses the numbered twelve; the yellow-trigger card starts with later missions. No missions 9+, campaigns, chat, bots, persistence, real-time timers or general pass exist here.
- Discussion restrictions rely on player compliance. The engine provides no chat. Owners can remember their own previously seen faces; these are not repeated as new public information unless a legal action reveals them.
- Rules fidelity is limited by the photographed detector wording and listed source ambiguities; these defaults are adaptations, not claims of a verified physical edition.

## Typed integration API

Import from `src/game/index.ts`:

```ts
createGame({ mission, playerIds, seed?, random?, captainId?, rules? }): GameState
retryGame(previous, source: number | (() => number), mission?): GameState
missionConfig(mission, playerCount): MissionConfig
parseCommand(input: unknown): Command | null
applyCommand(state, seatId, input: unknown, expectedRevision?): CommandResult
projectView(state, seatId): GameView | null
```

`createGame` accepts missions 1–8 and 2–5 unique nonempty player IDs. Supply **exactly one** randomness mode: `seed: safeInteger` for deterministic tests/replays, or `random: () => number` for fresh independent production draws in [0, 1). Invalid/both/missing random sources reject setup. Production **must inject a cryptographic random source** (provided by the server runtime), not use a small deterministic seed or `Math.random`: observable deals/markers/own faces must not narrow hidden state to a small replayable seed space. No seed or random source is retained in state/views. A Captain is randomly chosen from that source if omitted. Seat order is the input order. `retryGame` takes a fresh draw function in production or a seed number in tests, rotates Captain clockwise and resets **all** attempt state; it optionally selects a different supported mission. Callers own host permission, retry/start timing, lobby capacity and session management. The exported seeded helper is for tests/replays, never production deals or credentials.

**Never serialize `GameState` or command internals to a client or public log.** `GameState` is trusted server-only data. Return `projectView` separately for each authenticated seat, using session-derived seat identity (not an actor ID in a client command). Invalid seats return `null`. A view is a detached allowlist copy: own faces, public faces, positions, clues, markers, equipment, turn, dial, relations, history and outcomes. Hidden uncut faces have no `face` field. A clued teammate tile still has no face. No config draw internals, seed, discarded identities or hidden legal-action hints appear.

`pending` is public only as `{ ownerId }`; its owner alone also receives `options: string[]`. The same generic choose-one control suffices for target, actor, clue and exchange choices. Do not expose server-only pending `kind`, selected target, initiating exchange choice or option lists to other seats. Public history is already sanitized by the engine.

Every accepted command returns `{ ok: true, state: nextState }` with revision incremented once. Invalid shape, turn, choice, hidden-value-dependent own action, stale revision or unavailable card returns exactly `{ ok: false, error: "invalid-command" }`, without changing the original. Server callers **must** pass their validated request revision as `expectedRevision`; the optional default is for direct local use, not a stale-action protection at the transport boundary. A JSON envelope should be validated by the server before this call. Never send the returned authoritative state to the caller; project again. Unexpected programming errors throw rather than being disguised as rule rejection.

### Command shapes

Keys are integers 1–12 or `"yellow"`. Tile IDs are opaque per-attempt IDs, not faces.

```ts
{ type: "clue", wireId }                 // initial clue, in active seat order
{ type: "dual", keys: [key], targets: [wireId] }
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
{ type: "equipment", card: 6 | 9 }
{ type: "equipment", card: 7, playerIds: [one] /* or [one,two] */ }
{ type: "equipment", card: 8, value: 1 /* through 12 */ }
{ type: "equipment", card: 11, playerId }
```

Cards 3/5/10 are declared only through Dual modifiers, never as standalone `equipment` commands. Surplus properties, duplicate list entries, invalid categories, noninteger/out-of-range values and malformed arrays reject at the JSON boundary. Modifier validation failure rolls back **all** prior tentative consumption.

## Deterministic verification

From the repository root:

```sh
bun test src/game
tsc --noEmit --strict --target ES2022 --module ESNext --moduleResolution bundler src/game/index.ts
```

The Bun suite covers every mission × player-count combination, exact overrides, sorting, IDs, markers, chronological initial clues, stable slots, all cut variants, all twelve cards, combined detector/ray behavior, protected red, prompt confidentiality, malformed/stale/unauthorized commands, rollback, retry resets and complete scripted attempts through the engine commands. It uses fixed seeds and explicit resolution, no clock deadlines, sleeps or probabilistic assertions. Small hand fixtures mutate authoritative state **in tests only** to exercise precise branches; production commands never accept state or fixture mutations.
