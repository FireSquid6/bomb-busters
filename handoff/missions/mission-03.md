# Mission 03 — Training, Day 3

## Objective

Lesson 3: Avoiding red wires and introducing equipment. Win by clearing all stands without triggering a loss. See [core design](../design.md) for general mechanics.

## Setup

| Parameter | Standard configuration |
|---|---|
| Blue wires | 40 wires: four copies of each integer 1–10. |
| Red wires | Draw 1 from red 1.5–9.5; mark as definite. |
| Yellow wires | None |
| Equipment | Randomly select one numbered equipment card per player, excluding 11 (Coffee Mug) and 12 (Label =). |
| Character cards | One per player, including Captain; each has Double Detector. |
| Detonator | Start at player-count section. |
| Initial information | One numbered blue Info token per player. |

### Two-player override

Same as standard.

Both players use two stands. All unspecified setup properties remain unchanged.

### Setup procedure

1. Assign Captain, characters, and stands using the core design.
2. Construct the blue pool, draw the required special-wire candidates, and place their public board markers. For uncertain draws, secretly select the stated subset after revealing the candidate values; exclude remaining candidates without revealing their identities.
3. Shuffle included wires together and deal face down as evenly as possible across stands. Sort each stand independently in ascending sorting value.
4. Set the dial and prepare equipment, information and validation tokens.
5. Starting at the Captain, each player publicly marks one own blue wire with its numbered Info token. Start play at the Captain.

## Mission rules

- Red wires must not be cut. An ordinary red target causes immediate mission failure.
- If a player has only red wires remaining at the start of their turn, they must reveal those wires safely. They then stop taking turns.
- Board equipment starts locked, unlocks after the first pair of its numbered value is cut, and may be used once.
- Character Double Detector remains available independently of board equipment.
- When ready, players may advance to mission 8.

## End conditions

- Win when every stand is empty.
- Lose when the detonator reaches the skull or an unprotected red wire is selected for cutting.
- On retry, reset all state and change Captain.

## Source and implementation notes

Based on the supplied front and back of mission card 3 and the base rulebook. General setup mechanics are inherited, not newly introduced by this card. Standard configuration applies to 3–5 players; the two-player override takes precedence. The full special-wire pools are red 1.5–11.5 and yellow 1.1–11.1 unless a restricted range is stated.
