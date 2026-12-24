# Mission 05 — Training: Second Day in the Field

## Objective

Introduce uncertainty about yellow sorting values. Win by clearing all stands without triggering a loss. See [core design](../design.md) for general mechanics.

## Setup

| Parameter | Standard configuration |
|---|---|
| Blue wires | 48 wires: four copies of each integer 1–12. |
| Red wires | Draw 1 from full red pool; definite marker. |
| Yellow wires | Draw 3 candidates from full yellow pool; mark all three as possible; secretly include 2. |
| Equipment | Randomly select one numbered equipment card per player. |
| Character cards | One per player, including Captain; each has Double Detector. |
| Detonator | Start at player-count section. |
| Initial information | One numbered blue Info token per player. |

### Two-player override

48 blue, 2 red (definite), 2 yellow out of 3 candidates (possible).

Both players use two stands. All unspecified setup properties remain unchanged.

### Setup procedure

1. Assign Captain, characters, and stands using the core design.
2. Construct the blue pool, draw the required special-wire candidates, and place their public board markers. For uncertain draws, secretly select the stated subset after revealing the candidate values; exclude remaining candidates without revealing their identities.
3. Shuffle included wires together and deal face down as evenly as possible across stands. Sort each stand independently in ascending sorting value.
4. Set the dial and prepare equipment, information and validation tokens.
5. Starting at the Captain, each player publicly marks one own blue wire with its numbered Info token. Start play at the Captain.

## Mission rules

- The two actual yellow wires still match despite having different sorting values.
- Three yellow marker values are public but only two actual yellow tiles are in play.
- Do not reveal which candidate was excluded.
- Resolve all other actions using base rules.
- Players may advance to mission 8 when ready.

## End conditions

- Win when every stand is empty.
- Lose when the detonator reaches the skull or an unprotected red wire is selected for cutting.
- On retry, reset all state and change Captain.

## Source and implementation notes

Based on the supplied front and back of mission card 5 and the base rulebook. General setup mechanics are inherited, not newly introduced by this card. Standard configuration applies to 3–5 players; the two-player override takes precedence. The full special-wire pools are red 1.5–11.5 and yellow 1.1–11.1 unless a restricted range is stated.
