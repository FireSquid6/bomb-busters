# Mission 04 — Training: First Day in the Field

## Objective

Combine the rules introduced in missions 1–3. Win by clearing all stands without triggering a loss. See [core design](../design.md) for general mechanics.

## Setup

| Parameter | Standard configuration |
|---|---|
| Blue wires | 48 wires: four copies of each integer 1–12. |
| Red wires | Draw 1 from full red pool; definite marker. |
| Yellow wires | Draw 2 from full yellow pool; definite markers. |
| Equipment | Randomly select one numbered equipment card per player. |
| Character cards | One per player, including Captain; each has Double Detector. |
| Detonator | Start at player-count section. |
| Initial information | One numbered blue Info token per player. |

### Two-player override

48 blue, 1 red, 4 yellow (all four yellow values marked definite).

Both players use two stands. All unspecified setup properties remain unchanged.

### Setup procedure

1. Assign Captain, characters, and stands using the core design.
2. Construct the blue pool, draw the required special-wire candidates, and place their public board markers. For uncertain draws, secretly select the stated subset after revealing the candidate values; exclude remaining candidates without revealing their identities.
3. Shuffle included wires together and deal face down as evenly as possible across stands. Sort each stand independently in ascending sorting value.
4. Set the dial and prepare equipment, information and validation tokens.
5. Starting at the Captain, each player publicly marks one own blue wire with its numbered Info token. Start play at the Captain.

## Mission rules

- From this mission onward, include all 48 blue wires unless overridden.
- Clear the yellow wires in matching pairs, or by a legal Solo Cut. With two players there are four yellow wires; all remaining yellow wires can be solo cut if owned by one player under the general rules.
- Avoid the red wire and reveal it only once its owner's remaining hand consists entirely of red.
- Board equipment unlocks on the first matching pair of its trigger value.
- Players may advance to mission 8 when ready.

## End conditions

- Win when every stand is empty.
- Lose when the detonator reaches the skull or an unprotected red wire is selected for cutting.
- On retry, reset all state and change Captain.

## Source and implementation notes

Based on the supplied front and back of mission card 4 and the base rulebook. General setup mechanics are inherited, not newly introduced by this card. Standard configuration applies to 3–5 players; the two-player override takes precedence. The full special-wire pools are red 1.5–11.5 and yellow 1.1–11.1 unless a restricted range is stated.
