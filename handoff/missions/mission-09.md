# Mission 09 — A Sense of Priorities

## Objective

Clear all stands without triggering a loss. Inherit the [core design](../design.md) and [missions 9–19 shared rules](../missions-09-19.md) except where explicitly overridden below.

## Setup

| Parameter | Standard configuration (3–5 players) |
|---|---|
| Blue wires | 48 (four copies of each 1–12) |
| Red wires | 1 definite |
| Yellow wires | 2 definite |
| Equipment | Standard one per player unless overridden below |
| Characters, stands, dial, initial clues | Core rules unless overridden below |

### Two-player override

2 definite red, 4 definite yellow. Both players use two stands; all other parameters inherit the standard setup.

### Additional setup / overrides

Shuffle the 12 Number cards, draw three distinct values and lay them face up from left to right (A, B, C). Put the Sequence card side A above A.

## Mission rules

- At least two A wires must be cut before any B wire can be cut. At least two A and two B wires must be cut before any C wire can be cut.
- All other values may be cut in any order. Remaining A or B wires may still be cut after their respective gates open.
- After the first two A cuts, flip its Number card face down and move the Sequence card to B; repeat after the first two B cuts, moving it to C.
- If a player has only wires that they cannot cut because of the sequence restriction, the bomb explodes (the card gives the example of only C wires before B has been cut). Apply this to the active player's hand; ordinary safe red reveals still apply. The precise timing of the deadlock check is not specified; check at the start of the player's main action as an implementation convention.

## End conditions

Apply base win/loss and retry rules, plus the mission-specific conditions above. A loss is terminal for the current attempt.

## Source and implementation notes

Based on the supplied front and back of mission card 09 (IMG_0067.jpeg and IMG_0068.jpeg). Unprinted edge-case decisions are identified as implementation conventions or unresolved questions. 
