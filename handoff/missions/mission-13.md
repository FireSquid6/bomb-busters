# Mission 13 — Red Alert

## Objective

Clear all stands without triggering a loss. Inherit the [core design](../design.md) and [missions 9–19 shared rules](../missions-09-19.md) except where explicitly overridden below.

## Setup

| Parameter | Standard configuration (3–5 players) |
|---|---|
| Blue wires | 48 (four copies of each 1–12) |
| Red wires | 3 definite |
| Yellow wires | 0 |
| Equipment | Standard one per player unless overridden below |
| Characters, stands, dial, initial clues | Core rules unless overridden below |

### Two-player override

Captain receives two red wires (one per stand), other player receives one. Captain places no initial Info token. Both players use two stands; all other parameters inherit the standard setup.

### Additional setup / overrides

Draw three red wires and publish their definite markers. Do not shuffle them into the blue pool. Deal one red face down to each of the first three players clockwise from Captain (two-player exception above). Deal the blue wires as usual, independently of red assignment, and sort stands. Instead of choosing an Info token, each eligible player draws one at random. Return yellow Info tokens and redraw. If they have a matching blue wire, place it at that wire; if not, display the token face up beside the hand, indicating absence at setup.

## Mission rules

- Add a special main action: identify all three red wires simultaneously among all uncut wires. If even one selected wire is not red, lose immediately. On success clear/reveal all three red wires together, leaving other wires untouched.
- With four or five players, even a player with no red wires may perform this action. For two or three players the normal distribution ensures each starts with red.
- If a player has only red wires left, they must take this special action on their turn and cannot use ordinary Reveal Red Wires. Do not permit ordinary red reveals during this mission because the three must be resolved together.
- Special action targets may span any stands, including the actor's own. No partial success. Treat cleared reds as safely revealed rather than ordinary matching cuts for equipment purposes (implementation convention).

## End conditions

Apply base win/loss and retry rules, plus the mission-specific conditions above. A loss is terminal for the current attempt.

## Source and implementation notes

Based on the supplied front and back of mission card 13 (IMG_0067.jpeg and IMG_0068.jpeg). Unprinted edge-case decisions are identified as implementation conventions or unresolved questions. 
