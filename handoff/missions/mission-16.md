# Mission 16 — Time to Reprioritize (Is this déjà vu?)

## Objective

Clear all stands without triggering a loss. Inherit the [core design](../design.md) and [missions 9–19 shared rules](../missions-09-19.md) except where explicitly overridden below.

## Setup

| Parameter | Standard configuration (3–5 players) |
|---|---|
| Blue wires | 48 (four copies of each 1–12) |
| Red wires | 1 definite |
| Yellow wires | 2 out of 3 |
| Equipment | Standard one per player unless overridden below |
| Characters, stands, dial, initial clues | Core rules unless overridden below |

### Two-player override

2 definite red, 4 definite yellow. Both players use two stands; all other parameters inherit the standard setup.

### Additional setup / overrides

Shuffle the Number cards and draw three distinct cards face up left to right (A, B, C). Place the Sequence card side B above A.

## Mission rules

- All four A wires must be cut before any B wire can be cut. All four A and all four B wires must be cut before any C wire can be cut.
- All other values can be cut freely.
- After all four A wires have been cut, flip its Number card face down and move the Sequence card to B. Repeat after all four B wires have been cut, moving it to C.
- Unlike mission 9, this card does not explicitly state an automatic loss for a hand containing only blocked wires. Do not import that clause silently. If no legal action is available, flag a rules deadlock; an automatic loss is a proposed digital fallback, not an explicit card rule.

## End conditions

Apply base win/loss and retry rules, plus the mission-specific conditions above. A loss is terminal for the current attempt.

## Source and implementation notes

Based on the supplied front and back of mission card 16 (IMG_0067.jpeg and IMG_0068.jpeg). Unprinted edge-case decisions are identified as implementation conventions or unresolved questions. 
