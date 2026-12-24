# Mission 06 — Training: Third Day in the Field

## Objective

Introduce four yellow wires. Win by clearing all stands without triggering a loss. See [core design](../design.md) for general mechanics.

## Setup

| Parameter | Standard configuration |
|---|---|
| Blue wires | 48 wires: four copies of each integer 1–12. |
| Red wires | Draw 1 from full red pool; definite marker. |
| Yellow wires | Draw 4 from full yellow pool; all four definite. |
| Equipment | Randomly select one numbered equipment card per player. |
| Character cards | One per player, including Captain; each has Double Detector. |
| Detonator | Start at player-count section. |
| Initial information | One numbered blue Info token per player. |

### Two-player override

48 blue, 2 red (definite), 4 yellow (definite).

Both players use two stands. All unspecified setup properties remain unchanged.

### Setup procedure

1. Assign Captain, characters, and stands using the core design.
2. Construct the blue pool, draw the required special-wire candidates, and place their public board markers. For uncertain draws, secretly select the stated subset after revealing the candidate values; exclude remaining candidates without revealing their identities.
3. Shuffle included wires together and deal face down as evenly as possible across stands. Sort each stand independently in ascending sorting value.
4. Set the dial and prepare equipment, information and validation tokens.
5. Starting at the Captain, each player publicly marks one own blue wire with its numbered Info token. Start play at the Captain.

## Mission rules

- All four yellow wires share one match key.
- Dual Cut removes two matching yellow wires.
- Solo Cut is legal only when the actor owns all remaining yellow wires: all four initially, or the last two after a pair was cut.
- Players may advance to mission 8 when ready.

## End conditions

- Win when every stand is empty.
- Lose when the detonator reaches the skull or an unprotected red wire is selected for cutting.
- On retry, reset all state and change Captain.

## Source and implementation notes

Based on the supplied front and back of mission card 6 and the base rulebook. General setup mechanics are inherited, not newly introduced by this card. Standard configuration applies to 3–5 players; the two-player override takes precedence. The full special-wire pools are red 1.5–11.5 and yellow 1.1–11.1 unless a restricted range is stated.
