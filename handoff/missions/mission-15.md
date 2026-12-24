# Mission 15 — Mission in НОВОСИБИРСК

## Objective

Clear all stands without triggering a loss. Inherit the [core design](../design.md) and [missions 9–19 shared rules](../missions-09-19.md) except where explicitly overridden below.

## Setup

| Parameter | Standard configuration (3–5 players) |
|---|---|
| Blue wires | 48 (four copies of each 1–12) |
| Red wires | 1 out of 3 |
| Yellow wires | 0 |
| Equipment | Standard one per player unless overridden below |
| Characters, stands, dial, initial clues | Core rules unless overridden below |

### Two-player override

2 red out of 3 candidates; no yellow. Both players use two stands; all other parameters inherit the standard setup.

### Additional setup / overrides

Shuffle and draw the usual number of equipment cards, but place them face down without revealing identity. Shuffle all 12 Number cards face down; reveal the top card.

## Mission rules

- When all four wires matching the currently visible Number card have been cut, flip one hidden equipment card face up and make it usable immediately, ignoring its printed unlock number. Advance to the next Number card.
- If a newly revealed Number card corresponds to a value already fully cut, discard it and reveal the next without unlocking equipment. Repeat as necessary.
- Normal pair-based equipment unlocks do not apply; the Number deck controls availability. The illustration shows unlocking the first hidden card; use left-to-right slot order as the deterministic convention. Once all equipment is revealed, further unlock events grant nothing.
- Hidden equipment identities must not appear in client payloads. No yellow wires, so exclude False Bottom under the shared deck rule.

## End conditions

Apply base win/loss and retry rules, plus the mission-specific conditions above. A loss is terminal for the current attempt.

## Source and implementation notes

Based on the supplied front and back of mission card 15 (IMG_0067.jpeg and IMG_0068.jpeg). Unprinted edge-case decisions are identified as implementation conventions or unresolved questions. 
