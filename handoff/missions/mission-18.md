# Mission 18 — BAT-Helping-Hand

## Objective

Clear all stands without triggering a loss. Inherit the [core design](../design.md) and [missions 9–19 shared rules](../missions-09-19.md) except where explicitly overridden below.

## Setup

| Parameter | Standard configuration (3–5 players) |
|---|---|
| Blue wires | 48 (four copies of each 1–12) |
| Red wires | 2 definite |
| Yellow wires | 0 |
| Equipment | Standard one per player unless overridden below |
| Characters, stands, dial, initial clues | Core rules unless overridden below |

### Two-player override

3 definite red; no yellow. Both players use two stands; all other parameters inherit the standard setup.

### Additional setup / overrides

Shuffle all 12 Number cards face down. Put only General Radar (8) face up on the board, immediately available and reusable. No other Equipment cards. Nobody places initial Info tokens.

## Mission rules

- At the beginning of an active player's turn, if their hand contains only red wires, they must perform the normal Reveal Red Wires action instead.
- Otherwise the active player reveals the top Number card, uses General Radar on that value (all players report presence per stand), then nominates any player including themselves to attempt a Solo or Dual Cut of that value.
- The nominated player resolves the cut as actor, with their own hand and standard cut constraints. After resolution the next turn belongs to the player left of the original active player, not the nominated cutter. Skip empty hands normally.
- General Radar is reusable by all players throughout the mission and is never consumed. The normal prohibition on asking about previous Radar results remains.
- Discard a Number card permanently as soon as all four of its wires are cut; recycle unresolved Number cards by shuffling when the draw deck empties. Maintain a draw pile, recyclable spent pile and completed set; remove completed values even if not currently drawn.
- The card does not define what happens if a value has no legal cut, or whether a nominated cutter may combine personal equipment. Use ordinary character abilities when compatible; if no legal cut exists, flag the deadlock rather than silently inventing a pass. This is an unresolved edge case.

## End conditions

Apply base win/loss and retry rules, plus the mission-specific conditions above. A loss is terminal for the current attempt.

## Source and implementation notes

Based on the supplied front and back of mission card 18 (IMG_0067.jpeg and IMG_0068.jpeg). Unprinted edge-case decisions are identified as implementation conventions or unresolved questions. 
