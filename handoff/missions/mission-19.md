# Mission 19 — In the Belly of the Beast

## Objective

Clear all stands without triggering a loss. Inherit the [core design](../design.md) and [missions 9–19 shared rules](../missions-09-19.md) except where explicitly overridden below.

## Setup

| Parameter | Standard configuration (3–5 players) |
|---|---|
| Blue wires | 48 (four copies of each 1–12) |
| Red wires | 1 definite |
| Yellow wires | 2 out of 3 |
| Equipment | Standard one per player unless overridden below |
| Characters, stands, dial, initial clues | Core rules unless overridden below |

### Two-player override

No two-player override printed; use standard configuration. Both players use two stands; all other parameters inherit the standard setup.

### Additional setup / overrides

Prepare the mission-specific phone/audio timer. The card instructs players to start the Mission 19 sound file at the cave entrance. For digital play start the timer after setup, before the first turn.

## Mission rules

- Use normal clockwise play, standard equipment and ordinary action rules unless the timer ends the attempt first.
- User-supplied phone behavior: begin with a 15-minute detonation countdown; at 10 minutes it fakes players out and switches to 5 minutes.
- Digital interpretation (assumption): when the displayed remaining time first reaches 10:00, jump once to 05:00 and continue counting down. This means the real deadline is 10 minutes after start. The wording could instead mean 10 minutes of elapsed time; confirm before treating the timing as authoritative. Keep the trigger definition configurable.
- The fake-out must not reset on reconnection, pause, or rerender. Use the server clock and a per-attempt one-shot flag; do not expose the future jump in the normal player UI. At zero, lose immediately unless already won.
- On failure, restart the mission audio/timer with fresh attempt state and change Captain as usual. On success, unlock the Missions 20–30 box; no rules from that box are supplied.
- The original audio is not included in the supplied photos. The countdown behavior above comes from the user, not a transcription of the audio; any other audio-specific events are unverified.

## End conditions

Apply base win/loss and retry rules, plus the mission-specific conditions above. A loss is terminal for the current attempt.

## Source and implementation notes

Based on the supplied front and back of mission card 19 (IMG_0067.jpeg and IMG_0068.jpeg). Unprinted edge-case decisions are identified as implementation conventions or unresolved questions. Mission 19 timer behavior additionally comes from the user’s description.
