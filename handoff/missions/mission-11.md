# Mission 11 — Blue on Red, Looks Like We Are Dead

## Objective

Clear all stands without triggering a loss. Inherit the [core design](../design.md) and [missions 9–19 shared rules](../missions-09-19.md) except where explicitly overridden below.

## Setup

| Parameter | Standard configuration (3–5 players) |
|---|---|
| Blue wires | 48 (four copies of each 1–12) |
| Red wires | 0 |
| Yellow wires | 2 definite |
| Equipment | Standard one per player unless overridden below |
| Characters, stands, dial, initial clues | Core rules unless overridden below |

### Two-player override

0 red, 4 definite yellow; Captain places no initial Info token. Both players use two stands; all other parameters inherit the standard setup.

### Additional setup / overrides

Draw one random Number card and display it face up on the mission card. Its value is public.

## Mission rules

- Treat all four blue wires matching the displayed Number card as red for cutting and safe reveal. A cut of this value detonates the bomb.
- These wires can be safely revealed on the owner's turn only if they are the sole remaining wires in that player's combined hand; use the same action as Reveal Red Wires.
- Keep their original sorting values and artwork. Do not insert physical red tiles or red markers for them. Use the mission's effective hazard predicate in action resolution rather than changing their stored color.
- As a conservative implementation convention, prohibit declaring these wires as cut values and apply the normal red-wire protection exceptions unless clarified; the card itself states that cutting this value detonates the bomb. Do not unlock or validate a value through safe reveals, which are not cuts. Setup clue eligibility for hazardous blue wires is not explicitly addressed; apply the ordinary blue-clue rule unless clarified.

## End conditions

Apply base win/loss and retry rules, plus the mission-specific conditions above. A loss is terminal for the current attempt.

## Source and implementation notes

Based on the supplied front and back of mission card 11 (IMG_0067.jpeg and IMG_0068.jpeg). Unprinted edge-case decisions are identified as implementation conventions or unresolved questions. 
