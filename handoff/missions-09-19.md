# Missions 9–19 — shared extension rules

This extension supplements the [core design](design.md). Individual mission files take precedence. The supplied front and back card photos and the user’s Mission 19 timer explanation are the sources. No contents of missions 20–30 are assumed.

## Shared setup

All missions use all 48 blue wires. Unless a mission says otherwise, use the core stand allocation, dial, initial clues, character abilities and one shared equipment card per player. Red/yellow candidate counts use the existing definite/uncertain marker algorithm. No special wires of a color are used if the card does not show that color. The two-player strip overrides only the parameters it names.

The base rulebook introduces False Bottom from mission 9 for missions containing yellow wires. Include it in the numbered equipment pool only for those missions. Its trigger is the first yellow pair cut, subject to mission-specific unlock requirements. Missions without yellow use numbered equipment only. Mission 18 overrides the deck entirely.

## New components

- Number deck: 12 unique cards with values 1–12; shuffle independently from wires and equipment. Depending on mission, draw a single public value, three public values, equipment cover cards, or use a cycling draw pile. Face-down cards must not disclose values to clients.
- Sequence card: two sides, A (pair gate, mission 9) and B (four-wire gate, mission 16). Three ordered Number cards determine A/B/C values; a progress pointer and cut counts govern restrictions. Flipped Number cards retain their values internally.
- Phone/timer: mission 10 uses a normal timer, mission 19 uses its special countdown. Store server-authoritative start/deadline and fake-out state. No original mission 19 audio is supplied; an implementation may use a visual countdown with original sound cues instead.

## Engine integration

Extend mission configuration with hooks for setup overrides, effective hazard classification, permitted cut keys, special main actions, failure policy, equipment unlock predicates, clue polarity, turn scheduling and timer state. Do not hardcode special behavior in generic card components. Treat cut counts separately from safe reveals. Evaluate failure before ordinary success effects and prevent any action after a terminal result. Where order of simultaneous terminal events is unspecified, use server transaction ordering and document it.

- Sequence gates: validate the actual requested cut key before mutation; X or Y ray and detector resolution must not bypass a blocked value. A conservative implementation requires both declared keys to be currently allowed. Mission 9 has an explicit deadlock loss rule; mission 16 does not.
- Mission 10: free-order turn claims; retain previous actor and enforce the consecutive-turn rule. Timer runs continuously after setup.
- Mission 11: separate printed color and effective hazard. Safe reveal eligibility depends on all remaining wires being hazardous. Card says cutting the selected blue value detonates; ordinary protection interactions are not explicitly resolved.
- Mission 12: equipment unlock is conjunction of original trigger and additional Number-card trigger. Evaluate newly added False Bottom cards against historical cut counts immediately.
- Mission 13: red distribution is independent from blue shuffle; absence clues drawn at setup are time-specific, not permanent after exchanges. Triple-red action resolves atomically.
- Mission 14: rookie Dual Cut failure overrides ordinary dial penalty. Stabilizer unavailable to rookie.
- Mission 15: keep equipment identities server-side until unlocked by completing the visible Number value; ignore normal pair triggers.
- Mission 17: clue records need positive/negative polarity; a negative clue rules out a value, not all other values. Failed guesses against Rhett produce negative clues. No shared equipment activation by Rhett.
- Mission 18: separate turn owner from cut actor; reusable Radar, no initial clues, discard completed Number values, recycle incomplete ones. Do not disclose previous Radar answers through new UI conveniences that defeat the communication restriction.
- Mission 19: timer starts at 15:00 and jumps to 05:00 at the specified 10-minute trigger. Default interpretation is displayed remaining time reaches 10:00; see mission file for ambiguity.

## Acceptance tests

1. Mission 9 allows B after two A cuts; mission 16 rejects B until four A cuts. Both allow non-sequence values freely. C remains blocked until both prerequisites are met.
2. Mission 10 starts at 15:00 or 12:00 for two players, rejects a consecutive claim by a player in a 3+ player game with other players remaining, and loses at expiry.
3. Mission 11 treats the four displayed-value blue tiles as hazards while retaining original sort order; safe reveals require an all-hazard remaining hand.
4. Mission 12 unlocks an item only when both conditions are met; if cover and trigger match, one pair suffices. False Bottom new covers already satisfied are removed.
5. Mission 13 deals one red to each of first three players, or two to Captain and one to the other player in two-player mode; wrong triple selection loses, exact selection clears all three.
6. Mission 14 rookie failed Dual Cut loses even with dial room; rookie cannot activate Stabilizer.
7. Mission 15 completing a visible value unlocks one hidden card regardless of printed trigger; a value completed before its Number card is revealed is skipped without a reward.
8. Mission 17 fake initial clues are unequal and never on red; a failed guess targeting Rhett places negative rather than positive information.
9. Mission 18 Radar never becomes used, turn passes from the original nominator, and completed values are excluded from recycled decks.
10. Mission 19 countdown jumps exactly once and expires at its adjusted deadline. Reconnects do not restart the attempt; retry resets timer and jump flag.

## Remaining ambiguities

The photos do not supply clarification for all equipment interactions, sequence deadlocks in mission 16, or a no-legal-cut Radar turn in mission 18. Mission 14's title is partly obscured by glare; its functional rules are legible. Mission 19 audio itself is unavailable and the exact meaning of the 10-minute trigger needs confirmation. These are identified in the individual files; do not treat implementation defaults as official rulings.
