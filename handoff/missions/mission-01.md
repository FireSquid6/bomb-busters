# Mission 01 — Training, Day 1

## Objective

Lesson 1: Basic wire cutting. Win by clearing all stands without triggering a loss. See [core design](../design.md) for general mechanics.

## Setup

| Parameter | Standard configuration |
|---|---|
| Blue wires | 24 wires: four copies of each integer 1–6. |
| Red wires | None |
| Yellow wires | None |
| Equipment | No board equipment. |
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

- Only blue wires are in play.
- Dual Cut and Solo Cut are the available main actions.
- An incorrect Dual Cut advances the dial and reveals the target's value with an Info token, unless the dial reaches the skull.
- A successful cut preserves the original positions of the revealed tiles.
- Solo Cut requires all four copies of a value or the last two after the first pair has been cut.
- Never reveal the position of the active player's intended wire on a failed guess.
- Each character has one Double Detector use per attempt.

## End conditions

- Win when every stand is empty.
- Lose when the detonator reaches the skull or an unprotected red wire is selected for cutting.
- On retry, reset all state and change Captain.

## Source and implementation notes

Based on the supplied front and back of mission card 1 and the base rulebook. General setup mechanics are inherited, not newly introduced by this card. Standard configuration applies to 3–5 players; the two-player override takes precedence. The full special-wire pools are red 1.5–11.5 and yellow 1.1–11.1 unless a restricted range is stated.
