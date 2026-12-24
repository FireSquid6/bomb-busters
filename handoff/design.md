# Bomb Busters — implementation design

## Scope and authority

This specification models the cooperative tabletop game by Hisashi Hayashi, using the supplied English rulebook, board, character/equipment cards and missions 1–19. It is a behavioral specification, not a reproduction of the artwork. Mission files override base rules. Missions 9–19 are specified in [the extension](missions-09-19.md) and individual mission files; content from mission 20 onward is not specified; the rulebook mentions later equipment and characters but does not provide their full behavior. No external sources were used.

## 1. Objective and game structure

Two to five players cooperate to clear every wire from their stands. They win together when every stand is empty, including safely revealed red wires. They lose immediately if an unprotected red wire is selected in a cut or the detonator reaches the skull. The nominal 30-minute playtime is not a gameplay timer. Play proceeds clockwise from the Captain. Players with no remaining wires are skipped. Each active player must perform an available main action; equipment may modify an action or turn. There is no ordinary pass.

Missions are independent attempts. Training missions 1–3 introduce basic rules, 4–7 combine them, and 8 is the final exam. The rules recommend playing in order but do not require it; cards 3–7 allow advancing to 8 when ready. After completing mission 8, open missions 9–19 (see the extension). On failure, change Captain and restart; reset all attempt state. For subsequent missions the Captain normally passes to the left; choose randomly for the initial mission.

## 2. Components and data model

| Component | Quantity / domain |
|---|---|
| Blue wires | 48: four copies of each integer 1–12 |
| Red wires | 11: sorting values 1.5–11.5 |
| Yellow wires | 11: sorting values 1.1–11.1 |
| Stands | 5 |
| Character cards | 5, including Captain; identical Double Detector abilities in training |
| Equipment cards | 12 |
| Info tokens | 26: numbered tokens and 2 yellow tokens |
| Validation tokens | 12, one per completed blue value |
| Board markers | 3 red, 4 yellow, each with definite/possible indication |
| Other tokens | One equality and one inequality token |
| Mission cards | 8 initially accessible; 11 more in the missions 9–19 box |

Suggested implementation types (illustrative, not a required language):

```ts
type Color = "blue" | "yellow" | "red";
type Wire = { id: string; color: Color; sortKey: number; status: "uncut" | "cut" | "revealedRed" };
type Slot = { id: string; wire: Wire; info: number | "yellow" | null };
type Stand = { id: string; ownerId: string; slots: Slot[] };
type Player = { id: string; standIds: string[]; doubleDetectorUsed: boolean };
type Marker = { color: "yellow" | "red"; sortKey: number; certainty: "definite" | "possible" };
type EquipmentState = "locked" | "available" | "used";
type Phase = "setup" | "initialClues" | "playing" | "won" | "lost";
```

Use integer tenths for sort keys internally if desired (blue 10–120, yellow 11–111, red 15–115). Match keys are blue integer values, a single shared yellow value, and a single shared red value. Red is never a legal declared cut value. Decimal values exist solely to sort and mark possible positions, not to distinguish matching yellow wires. Each physical tile needs a unique ID even when it matches another tile.

Maintain immutable slot order during ordinary cuts. A cut tile remains visible at its former position in front of the stand; do not compact the stand or conceal historical tiles. Store relation labels on pairs of slots/wires as appropriate; keep a public history of revealed information. A hand is the union of a player's stands, but sorting constraints apply separately to each stand.

Game state also contains mission configuration, ordered player IDs, Captain and active player, markers, equipment states, used character abilities, detonator position, validation set, public action history and outcome. Keep undealt/discarded special-wire identities secret when a mission uses uncertain markers.

## 3. Setup algorithm

1. Select mission and apply player-count overrides. Assign Captain and one character card per player.
2. Allocate stands: 2 players each get two; 3 players: Captain gets two, others one; 4 or 5 players each get one.
3. Collect four copies of each blue value specified by mission (normally 1–12).
4. Draw special wires uniformly without replacement from the mission's permitted color/value pools. For ordinary draws, reveal their sorting values publicly and place definite markers on corresponding board positions (between consecutive blue values). For a draw of K out of N, reveal N candidates, place possible/question-mark markers for all N, shuffle the candidates secretly and include exactly K; set remaining candidates aside without revealing which were excluded. Draw different colors separately. Marker information does not reveal ownership or stand position.
5. Shuffle all included wires together face down. Distribute as equally as possible across **stands**, not players. Deal and sort each stand independently. Each owner sees their own tiles only. If total is not divisible by stand count, stand sizes may differ by one. The exact assignment of extra tiles is unspecified; use a deterministic clockwise round-robin starting at the Captain as an implementation convention.
6. Set detonator to the section matching player count. The board shows the clockwise failure sequence 5-player start → 4-player start → 3-player start → 2-player start → unnumbered orange space → skull. Thus the number of ordinary failures that causes loss is respectively 5, 4, 3, or 2. Store remaining failures or an explicit dial index. The purple section is not part of the normal failure sequence.
7. Select equipment randomly, one card per player unless mission disables equipment. Place face up but locked. Mission 3 excludes cards 11 and 12; do not draw them. See equipment eligibility below for an ambiguity regarding the yellow-trigger card. Initialize validation and info token pools.
8. Starting with Captain and proceeding clockwise, each player chooses exactly one of their own blue wires and places the corresponding numbered Info token at its position. A player with two stands still places only one token total. No yellow initial clues. Then Captain takes the first turn.

## 4. Visibility and communication

A player sees the faces of their own uncut wires, the backs/positions of teammates' uncut wires, all cut/revealed wires, public markers, info tokens, equipment states, validation tokens, dial and turn order. No player can see hidden discarded candidates or another player's uncut faces except public clue information. A server-authoritative implementation should project separate views and avoid leaking hidden values through validation errors, logs, network payloads, or legal-action hints for other players.

Players may discuss general tactics, equipment, special rules and remind teammates to use equipment. They may not discuss or imply their own hidden wire values, verbally recall previous-turn information, or share guesses/assumptions aloud outside legal actions. Public board state itself remains available. When declaring a cut, reveal only the declared value, not the position of the active player's matching wire until success. A digital implementation may restrict chat or rely on player compliance; the rulebook does not specify enforcement.

## 5. Main actions

### Dual Cut

Actor chooses a blue value or yellow that exists among their own uncut wires, points to one uncut wire belonging to a different player and declares that match key. Both stands of either player are valid. Actor need not expose which of their wires will be used.

- Correct: target owner reveals and cuts the selected tile, and actor reveals and cuts one of their matching tiles (actor chooses if multiple). Preserve positions. No dial advance.
- Incorrect blue/yellow target: neither tile is cut, advance dial once. If the mission has not ended, place a public Info token giving target's actual blue value or yellow category, not its decimal. Actor does not reveal their own tile.
- Red target: immediate loss, except detector and Stabilizer protections described below.

After success, process equipment unlocks and blue validation; check victory. After failure, check skull and terminate if reached. Otherwise finish turn and advance clockwise to the next player with uncut wires.

### Solo Cut

Actor can cut all remaining wires of a match key if all those wires are in their own hand. For blue, this means all four copies, or the final two after the first pair was cut. For yellow, use the mission's actual total yellow count, normally two or four; all remaining yellow wires must be owned by actor. Actor cannot solo cut just two of four still-uncut matching wires. Both of actor's stands count together. Reveal and cut the full eligible group in one action. Red cannot be solo cut.

### Reveal Your Red Wires

If actor has at least one uncut wire and all their remaining wires are red, reveal them safely at the start of their turn (mission 3 explicitly requires this). Preserve positions. No dial cost. They have no further turns, unless an exceptional rule restores wires (none in training). If other players still have wires, play continues. This action is not a cut and does not unlock equipment.

## 6. Shared bookkeeping

After all four blue wires of a value are cut, place its Validation token on the corresponding board number. Do not validate values excluded from a mission or yellow/red categories. Track counts of cut wires by match key. Equipment associated with a blue value unlocks as soon as the first pair of that value is cut, including a four-wire solo cut; slide the card to indicate availability. A used card stays used even after further matching cuts. Equipment is one-use unless a specific effect explicitly restores it. Character abilities are separate from board equipment.

Do not advance the dial on a correct action. On an ordinary incorrect action advance exactly one space regardless of how many targets a detector examined. At skull the mission ends; no further equipment can rescue a terminal game. An immediate red loss also ends the mission. Evaluate victory only after all remaining wires (including red) are cleared. Players with only red are not automatically cleared out of turn.

## 7. Character ability: Double Detector

Every training character, including Captain, has one use per mission. During an actor's Dual Cut, declare one matching blue value (the character rule itself says a value; the photographed card/rules do not expressly exclude yellow for Double Detector, unlike Triple/Super — see assumptions) and select two distinct uncut wires on **one teammate's stand** rather than one.

- At least one matches: successful Dual Cut of one matching target and one actor wire. If both match, target owner chooses one to cut without revealing that the other matched. If just one matches, do not reveal the other.
- No match: advance dial once. Target owner selects one of the two non-red wires and places one Info token for its actual value. If exactly one candidate is red, do not explode; the clue must be placed on the non-red candidate. If both are red, apply red-loss behavior (inferred from the explicit exception for exactly one red).
- Flip character card face down on use, irrespective of success. Emergency Batteries can restore it.

The photographed character rules have glare over some text. The above reconstructs the visible conditions; exact yellow eligibility and both-red handling should be verified against a clean copy before claiming strict fidelity.

## 8. Equipment cards

All selected cards begin locked. Only available cards may be used. Flip face down on use. Multiple equipment effects can be used in succession if timing permits. Most are usable by anyone at any time; actor-only cards require the active turn. The rulebook explicitly allows X or Y ray combined with Double, Triple or Super Detector. Do not automatically permit arbitrary stacking of mutually exclusive target-count modifiers; see assumptions.

| Trigger | Card | Timing | Effect |
|---|---|---|---|
| 1 | Label ≠ | Any time | Mark two adjacent wires of different match keys on user's stand. One may already be cut. Any two red or any two yellow count as identical, not different. |
| 2 | Walkie-Talkies | Any time | User and teammate each choose one uncut wire, place it face down for the other, exchange, and insert into their stands in sorted order. Any color including red/yellow. If recipient has two stands, insert into the stand from which they gave a wire. Everyone sees source and destination positions, not hidden faces. |
| 3 | Triple Detector | Actor's turn, Dual Cut | Declare one non-yellow blue value and point to three distinct uncut wires on one teammate stand. Resolve like Double Detector with three candidates. |
| 4 | Post-It | Any time | Place one Info token on one of user's blue wires. |
| 5 | Super Detector | Actor's turn, Dual Cut | Declare one non-yellow blue value and target all uncut wires on one teammate stand; resolve like Double Detector. |
| 6 | Rewinder | Any time | Move dial back one space. |
| 7 | Emergency Batteries | Any time | Choose one or two previously used character cards and restore their personal abilities. |
| 8 | General Radar | Any time | Declare an integer 1–12. Each player including user answers whether they have at least one uncut blue wire of that value; players with two stands answer separately for each. |
| 9 | Stabilizer | Start of actor's turn, before Dual Cut | Protect the ensuing Dual Cut: on failure the dial does not move; red selection does not explode. If a wrong wire is pointed at, teammate still provides an Info token (number or yellow). Red cannot be represented by an ordinary Info token; see ambiguity below. |
| 10 | X or Y ray | Actor's turn, Dual Cut | Declare two different match keys (yellow allowed) while pointing to one target. Actor must possess both keys. Success if target matches either; cut one matching actor wire and the target. Can combine with a detector to test multiple positions against either key. |
| 11 | Coffee Mug | Actor's turn | Skip own turn and choose next active player without consulting teammates. Clockwise order resumes from chosen player. |
| 12 | Label = | Any time | Mark two adjacent wires of the same match key on user's stand. One may already be cut; two yellow or two red count as equal. |
| Yellow pair | False Bottom | Instant on activation | Draw two equipment cards and add them to the current board. They may already qualify for immediate availability based on cut counts. |

The supplied photograph shows all numbered cards 1–12 plus False Bottom, for 13 visible equipment cards. The rulebook component list says 12 equipment cards and says yellow-trigger equipment is introduced from mission 9. Therefore treat the numbered 12 as the training deck, and False Bottom as later equipment, disabled in missions 1–8. Its effect is active from mission 9 in missions containing yellow wires; see the extension. From mission 55 additional equipment requiring four matching cuts is mentioned, but no card definitions are supplied.

## 9. Resolution architecture and edge cases

Use a transaction/state machine rather than exposing hidden information in UI callbacks. Suggested phases for a Dual Cut: validate actor/ownership/declared values and selected target IDs → consume declared modifiers → evaluate hidden target matches → if success, target owner selects one matching candidate privately if necessary, actor selects matching own tile → reveal/cut pair → unlock/validate → check terminal outcome → next turn. On failure determine permitted clue privately, apply dial/red outcome and publish only allowed information. Any mandatory owner choice should be represented as a pending decision, not as a new turn. Equipment timing windows must not allow a player to rewind after the game already ends.

The following are **implementation conventions or unresolved source details**, not authoritative printed rules:

- Double Detector yellow eligibility: allow it by default because its visible rule says a value without explicit exclusion; expose a configuration switch pending verification. Triple and Super explicitly exclude yellow declarations. For combined X or Y and Triple/Super, whether one declaration may be yellow despite the detector restriction is not clearly resolved; default to requiring both blue for those combinations, unless a rules clarification overrides it.
- Detector failures with multiple red targets: generalize the one-red exception to any failed detector with at least one non-red candidate (give one non-red clue); all-red selection loses unless protected. This extension to Triple/Super is not explicitly spelled out. Correct matches take priority over nonmatching red candidates.
- Stabilizer against red: no explosion or dial movement; leave the target uncut and do not fabricate a numbered/yellow token. Whether a red identity is explicitly announced is unclear; default to publishing that a protected red was encountered for a single target, with no physical token. For detectors apply the normal permitted non-red clue if available.
- Rewinder has no stated lower bound in the visible card text. Default to clamping at the mission's initial dial position; make configurable if the physical board permits rewinding beyond start.
- For a failed guess on an already-clued wire, retain existing clue rather than allocating another duplicate. For exhausted physical token pools, digital metadata can record equivalent clues; physical-token scarcity rules are not supplied. The numbered pool is assumed to contain two per number from the stated total of 26 including two yellow.
- Walkie-Talkies changes sorted position and may affect old clues and relation labels. Preserve known wire identity/clue information through the swap; remove a relation label if its pair no longer satisfies adjacency, retain historical public information. Relative placement of equal values and handling of a now-empty stand/player are not specified; choose stable insertion among equal keys and allow only teammates who have an uncut wire to exchange.
- Label cards: use the card user's own stand as a conservative default; the card wording is less explicit about ownership than Post-It. Adjacent means neighboring original stand positions, including a cut tile as permitted by card; do not bridge gaps silently. Equipment cards may be used by a player with no remaining wires if timing and effect permit; the rulebook only explicitly skips their main turns.
- Coffee Mug: choose another player with remaining wires. General Radar answers are public facts at the time of use, not permanent claims after swaps/cuts. For False Bottom, if fewer than two unused cards remain, draw as many as available (implementation convention).
- Optional equipment during pending resolution: restrict to explicit pre-action or between-action windows unless combined modifiers are declared together. Rulebook says many items can be used at any time but does not define interrupt priority.

## 10. Acceptance tests

- A four-player mission starts with one stand each; a three-player mission has four stands with Captain owning two; two-player mission uses four stands. Initial clues equal player count, not stand count.
- Every stand sorted by decimal sort key, independent of other stands. All dealt IDs unique; color totals match mission configuration. Markers for K-of-N show N candidates but only K hidden tiles are dealt.
- Blue 5 against blue 5 cuts exactly two, leaves stable positions, unlocks equipment 5 on first pair, validates 5 only on fourth cut. Blue 5 against blue 6 costs one failure and exposes target 6, not actor position.
- Yellow 1.1 and 9.1 match. Incorrect guess against yellow exposes category, not decimal. Red target causes immediate loss unless protected.
- Solo cut rejected for two blue copies in actor hand when other two remain elsewhere; accepted when the other pair has been cut. Four-wire solo cut unlocks and validates the value in one resolution.
- A player's all-red remaining hand clears safely on their own turn, not automatically when the final blue is cut elsewhere. Empty players skipped; all stands empty wins.
- Double Detector with two matches reveals only chosen target; with one red and one wrong blue reveals the blue and advances dial once. Character ability cannot be used twice without Batteries.
- Locked/used equipment cannot be used. Failed Stabilizer action does not advance dial. Rewinder cannot rescue terminal loss. Coffee Mug changes next active player and subsequent clockwise order.
- A non-owner client never receives hidden uncut faces, discarded candidate identity, or a list of which detector targets match.

## Source index

Supplied rulebook pp. 1–7 and quick reference; photographed board; five character cards and equipment cards; front and back of missions 1–19; user-supplied Mission 19 timer behavior. Mission files contain the individual configurations. Card text and rulebook are paraphrased for implementation; no contents from mission 20 onward are assumed.
