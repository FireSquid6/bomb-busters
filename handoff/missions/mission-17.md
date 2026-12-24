# Mission 17 — Rhett Herrings

## Objective

Clear all stands without triggering a loss. Inherit the [core design](../design.md) and [missions 9–19 shared rules](../missions-09-19.md) except where explicitly overridden below.

## Setup

| Parameter | Standard configuration (3–5 players) |
|---|---|
| Blue wires | 48 (four copies of each 1–12) |
| Red wires | 2 out of 3 |
| Yellow wires | 0 |
| Equipment | Standard one per player unless overridden below |
| Characters, stands, dial, initial clues | Core rules unless overridden below |

### Two-player override

3 definite red; no yellow. Both players use two stands; all other parameters inherit the standard setup.

### Additional setup / overrides

Shuffle and deal character cards face down; reveal them. Ensure Captain is among dealt cards, with random recipient. The Captain is called Rhett Herrings. Instead of the normal single clue, Rhett places two chosen fake Info tokens on two non-red wires in their hand. Each token value must differ from the actual wire value. Other players place their normal clue.

## Mission rules

- All Info tokens Rhett places on their own wires are negative clues: the wire does NOT match the displayed value. Use explicit polarity metadata rather than ordinary equality clues.
- After a failed Dual Cut targeting Rhett's hand, Rhett places an Info token showing the stated (incorrect) guess on the chosen wire instead of its true value. Standard failure penalties still apply; an unprotected red target still loses. For a detector failure, use the normal eligible clue target selection and record the failed declaration as negative; multi-value guesses need an explicit chosen negative key (implementation convention).
- Rhett cannot activate shared Equipment cards, but may participate in Walkie-Talkies (2) or General Radar (8) used by another player. Character personal equipment is not a shared Equipment card and remains available by default.
- Preserve polarity if wires move under Walkie-Talkies. Initial fake clues are limited to non-red wires. Numbered tokens are used for initial clues under ordinary setup restrictions.

## End conditions

Apply base win/loss and retry rules, plus the mission-specific conditions above. A loss is terminal for the current attempt.

## Source and implementation notes

Based on the supplied front and back of mission card 17 (IMG_0067.jpeg and IMG_0068.jpeg). Unprinted edge-case decisions are identified as implementation conventions or unresolved questions. 
