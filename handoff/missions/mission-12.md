# Mission 12 — Wrapped in Red Tape

## Objective

Clear all stands without triggering a loss. Inherit the [core design](../design.md) and [missions 9–19 shared rules](../missions-09-19.md) except where explicitly overridden below.

## Setup

| Parameter | Standard configuration (3–5 players) |
|---|---|
| Blue wires | 48 (four copies of each 1–12) |
| Red wires | 1 definite |
| Yellow wires | 4 definite |
| Equipment | Standard one per player unless overridden below |
| Characters, stands, dial, initial clues | Core rules unless overridden below |

### Two-player override

2 definite red, 4 definite yellow. Both players use two stands; all other parameters inherit the standard setup.

### Additional setup / overrides

Draw one Number card per equipment card and place it face up over that card, leaving the equipment's own unlock value visible. Draw without replacement from the shuffled Number deck.

## Mission rules

- Equipment requires both its normal pair of matching cuts and a pair matching its covering Number card. Either order is valid.
- Remove a covering Number card immediately when its value has been cut twice. A single pair satisfies both requirements if the values coincide.
- If False Bottom activates, place a Number card on each of its two new equipment cards. If the corresponding pair has already been cut, immediately discard that covering card. Apply the normal unlock check as well.
- Keep independent counters for the normal trigger and covering requirement, including the yellow-pair trigger on False Bottom. Use cumulative actual cuts, not safe reveals. The card does not specify Number deck exhaustion; retain the unused deck and document any fallback if it runs out.

## End conditions

Apply base win/loss and retry rules, plus the mission-specific conditions above. A loss is terminal for the current attempt.

## Source and implementation notes

Based on the supplied front and back of mission card 12 (IMG_0067.jpeg and IMG_0068.jpeg). Unprinted edge-case decisions are identified as implementation conventions or unresolved questions. 
