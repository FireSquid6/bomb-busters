import { expect, test } from "bun:test";
import { advanceClock, applyCommand, createGame, projectView, retryGame } from "./index";
import { allWires, hand, matchKey } from "./rules-core";
import type { Command, GameState, Key, Wire } from "./types";

const seats = ["a", "b", "c", "d", "e"];
function deal(mission: number, players = 3) {
  return createGame({ mission, playerIds: seats.slice(0, players), captainId: "a", seed: 22, now: 0 });
}
function run(state: GameState, actor: string, command: Command, now = 0) {
  const result = applyCommand(state, actor, command, state.revision, now, () => 0);
  if (!result.ok) throw new Error(`Rejected M${state.config.mission} ${actor}: ${JSON.stringify(command)}`);
  return result.state;
}
function reject(state: GameState, actor: string, command: Command) {
  expect(applyCommand(state, actor, command, state.revision, 0)).toEqual({ ok: false, error: "invalid-command" });
}
function finishSetup(state: GameState, now = 0) {
  while (state.phase === "initialClues") {
    const actor = state.activePlayerId;
    const wire = hand(state, actor).find(wire => wire.color === "blue")!;
    state = run(state, actor, { type: "clue", wireId: wire.id }, now);
  }
  return state;
}
function fixture(mission: number, rows: (Key | "red")[][]) {
  const state = deal(mission, rows.length);
  state.phase = "playing";
  state.activePlayerId = "a";
  state.equipment = [];
  state.stands = rows.map((row, i) => ({ id: `s${i}`, ownerId: seats[i]!, wires: row.map((key, j): Wire => ({
    id: `${seats[i]}${j}`, status: "uncut", info: null, color: typeof key === "number" ? "blue" : key,
    sortKey: typeof key === "number" ? key * 10 : key === "red" ? 15 : 11,
  })) }));
  return state;
}
const solo = (key: Key): Command => ({ type: "solo", key });
const dual = (key: Key, target: string): Command => ({ type: "dual", keys: [key], targets: [target] });

const layout: [number, number, number, number, number, number, number, number, number][] = [
  // mission, red included/candidates, yellow included/candidates, then two-player values
  [9, 1, 1, 2, 2, 2, 2, 4, 4], [10, 1, 1, 4, 4, 1, 1, 4, 4], [11, 0, 0, 2, 2, 0, 0, 4, 4],
  [12, 1, 1, 4, 4, 2, 2, 4, 4], [13, 3, 3, 0, 0, 3, 3, 0, 0], [14, 2, 2, 2, 3, 3, 3, 4, 4],
  [15, 1, 3, 0, 0, 2, 3, 0, 0], [16, 1, 1, 2, 3, 2, 2, 4, 4], [17, 2, 3, 0, 0, 3, 3, 0, 0],
  [18, 2, 2, 0, 0, 3, 3, 0, 0], [19, 1, 1, 2, 3, 1, 1, 2, 3],
];
for (const [mission, ...expectations] of layout) test(`mission ${mission} setup for 2–5 players`, () => {
  for (const players of [2, 3, 4, 5]) {
    const state = deal(mission, players);
    const [reds, redMarkers, yellows, yellowMarkers] = players === 2 ? expectations.slice(4) : expectations;
    const wires = allWires(state);
    expect(wires.filter(w => w.color === "blue")).toHaveLength(48);
    expect(wires.filter(w => w.color === "red")).toHaveLength(reds!);
    expect(wires.filter(w => w.color === "yellow")).toHaveLength(yellows!);
    expect(state.markers.filter(m => m.color === "red")).toHaveLength(redMarkers!);
    expect(state.markers.filter(m => m.color === "yellow")).toHaveLength(yellowMarkers!);
    expect(new Set(wires.map(w => w.id)).size).toBe(wires.length);
    expect(state.config.equipmentPool.includes(13)).toBe(!!yellows);
    expect(state.equipment).toHaveLength(mission === 18 ? 1 : players);
    if (mission === 10) expect(state.config.equipmentPool).not.toContain(11);
  }
});

test("sequence gates enforce a pair vs. a full value, including both ray declarations", () => {
  for (const [mission, cut] of [[9, 2], [16, 4]] as const) {
    const state = fixture(mission, [[1, 1, 1, 1, 2, 2, 3, 4], [2, 3, 4], [4]]);
    state.missionState.sequence = [1, 2, 3];
    state.equipment = [{ card: 10, state: "available" }];
    reject(state, "a", { type: "dual", keys: [1, 2], targets: ["b0"], ray: true });
    expect(state.equipment[0]!.state).toBe("available");
    reject(state, "a", dual(2, "b0"));
    expect(applyCommand(state, "a", dual(4, "b2"), 0, 0).ok).toBe(true);
    for (const wire of hand(state, "a").slice(0, 2)) wire.status = "cut";
    expect(applyCommand(state, "a", dual(2, "b0"), 0, 0).ok).toBe(cut === 2);
    const ready = run(state, "a", solo(1));
    expect(projectView(ready, "b")?.missionRules?.sequence).toEqual([null, 2, 3]);
    reject(ready, "b", dual(3, "a6"));
    const opened = run(ready, "b", dual(2, "a4"));
    expect(opened.pending?.kind).toBe("actor");
  }
});

test("only mission 9 loses on a sequence-blocked active hand", () => {
  for (const mission of [9, 16]) {
    const state = fixture(mission, [[3, 3], [1, 1], [2, 2]]);
    state.missionState.sequence = [1, 2, 3];
    expect(projectView(state, "a")?.missionRules?.deadlock).toBe(true);
    expect(projectView(state, "b")?.missionRules?.deadlock).toBeUndefined();
    if (mission === 9) expect(run(state, "a", solo(3)).outcome).toBe("sequence");
    else reject(state, "a", solo(3));
  }
});

test("A Rough Patch starts after clues, serializes turn claims and prohibits consecutive play except where allowed", () => {
  for (const players of [2, 3]) {
    const dealState = deal(10, players);
    expect(dealState.timer).toBeUndefined();
    const started = finishSetup(dealState, 123);
    expect(started.timer?.deadline).toBe(123 + (players === 2 ? 12 : 15) * 60_000);
    expect(started.activePlayerId).toBe("");
    const state = fixture(10, players === 2 ? [[1, 1, 3, 3], [2, 2]] : [[1, 1, 3, 3], [2, 2], [4, 4]]);
    state.activePlayerId = "";
    const claim = { type: "claimTurn" } as const;
    const claimed = run(state, "a", claim);
    reject(claimed, "b", claim);
    expect(applyCommand(claimed, "b", claim, state.revision, 0).ok).toBe(false);
    const again = run(claimed, "a", solo(1));
    expect(again.activePlayerId).toBe("");
    expect(applyCommand(again, "a", claim, again.revision, 0).ok).toBe(players === 2);
    expect(run(again, "b", claim).activePlayerId).toBe("b");
    for (const stand of again.stands.slice(1)) stand.wires.forEach(wire => { wire.status = "cut"; });
    expect(run(again, "a", claim).activePlayerId).toBe("a");
    expect(advanceClock(started, started.timer!.deadline).outcome).toBe("timeout");
  }
});

test("Blue on Red preserves artwork, keeps hazards private and only allows an all-hazard reveal", () => {
  const setup = deal(11, 2);
  expect(setup.activePlayerId).toBe("b");
  expect(finishSetup(setup).initialCluePlayers).toEqual(["b"]);
  const state = fixture(11, [[1, 2, 2], [2, 2], [3, 3]]);
  state.missionState.current = 2;
  expect(projectView(state, "a")!.stands[1]!.wires[0]!.hazard).toBeUndefined();
  expect(projectView(state, "b")!.stands[1]!.wires[0]).toMatchObject({ face: { color: "blue", sortKey: 20 }, hazard: true });
  reject(state, "a", solo(2));
  reject(state, "a", { type: "revealRed" });
  expect(run(state, "a", dual(1, "b0")).outcome).toBe("red");
  state.equipment = [{ card: 9, state: "available" }];
  const protectedState = run(state, "a", { ...dual(1, "b0"), stabilizer: true } as Command);
  expect(protectedState.failures).toBe(0);
  const revealed = run(protectedState, "b", { type: "revealRed" });
  expect(hand(revealed, "b")).toHaveLength(0);
  expect(revealed.validations).not.toContain(2);
});

test("Wrapped in Red Tape checks both triggers; False Bottom resolves historical cuts", () => {
  const state = fixture(12, [[1, 1, 4, 4], [2, 2, 3, 3, 4], ["yellow", "yellow", 4]]);
  for (const wire of hand(state, "a").slice(2)) wire.status = "cut";
  state.equipment = [{ card: 1, state: "locked", cover: 2 }, { card: 2, state: "locked", cover: 2 }, { card: 3, state: "locked", cover: 1 }, { card: 13, state: "locked", cover: 1 }];
  state.equipmentDeck = [4, 5, 6];
  state.missionState.numbers = [1, 2, 3];
  const first = run(state, "a", solo(1));
  expect(first.equipment[0]).toMatchObject({ state: "locked", cover: 2 });
  expect(first.equipment[2]).toEqual({ card: 3, state: "locked" });
  const second = run(first, "b", solo(2));
  expect(second.equipment.slice(0, 2).map(item => item.state)).toEqual(["available", "available"]);
  const yellow = run(second, "c", solo("yellow"));
  expect(yellow.equipment[3]!.state).toBe("available");
  const drawn = run(yellow, "b", { type: "equipment", card: 13 });
  expect(drawn.equipment.slice(3)).toEqual([{ card: 13, state: "used" }, { card: 4, state: "available" }, { card: 5, state: "locked" }]);
  expect(drawn.equipmentDeck).toEqual([6]);
  reject(drawn, "b", { type: "equipment", card: 13 });
});

test("Red Alert deals red separately and resolves three selected reds atomically", () => {
  for (const players of [2, 3, 4, 5]) {
    const state = deal(13, players);
    expect(state.phase).toBe("playing");
    expect(state.initialCluePlayers).toHaveLength(players === 2 ? 1 : players);
    if (players === 2) {
      expect(state.stands.filter(s => s.ownerId === "a").map(s => s.wires.filter(w => w.color === "red").length)).toEqual([1, 1]);
      expect(hand(state, "b").filter(w => w.color === "red")).toHaveLength(1);
    } else {
      expect(state.players.map(p => hand(state, p.id).filter(w => w.color === "red").length)).toEqual([1, 1, 1, ...Array(players - 3).fill(0)]);
    }
    for (const clue of state.missionState.absence!) expect(hand(state, clue.playerId).some(w => matchKey(w) === clue.value)).toBe(false);
  }
  const state = fixture(13, [["red"], ["red", 1, 1], ["red", 2, 2], [3, 3]]);
  reject(state, "a", { type: "revealRed" });
  reject(state, "a", { type: "tripleRed", wireIds: ["a0", "b0", "b0"] });
  const wrong = run(state, "a", { type: "tripleRed", wireIds: ["a0", "b0", "c1"] });
  expect(wrong.outcome).toBe("red");
  expect(allWires(wrong).every(w => w.status === "uncut")).toBe(true);
  state.activePlayerId = "d";
  const cleared = run(state, "d", { type: "tripleRed", wireIds: ["a0", "b0", "c0"] });
  expect(allWires(cleared).filter(w => w.status === "revealedRed")).toHaveLength(3);
  expect(cleared.activePlayerId).toBe("b");
  reject(cleared, "b", { type: "tripleRed", wireIds: ["b1", "b2", "c1"] });
});

test("rookie failure overrides the dial and Stabilizer is prohibited only for the rookie", () => {
  const state = fixture(14, [[1], [2, 2], [3]]);
  state.equipment = [{ card: 9, state: "available" }];
  reject(state, "a", { type: "equipment", card: 9 });
  reject(state, "a", { type: "dual", keys: [1], targets: ["b0"], stabilizer: true });
  const failed = run(state, "a", { type: "dual", keys: [1], targets: ["b0", "b1"], detector: "double" });
  expect(failed.outcome).toBe("rookie");
  expect(failed.failures).toBe(0);
  expect(failed.pending).toBeNull();
  state.activePlayerId = "b";
  expect(run(state, "b", { type: "equipment", card: 9 }).stabilizer).toBe(true);
});

test("hidden equipment never projects until an active Number card completes; skipped numbers grant nothing", () => {
  const state = fixture(15, [[1, 1, 1, 1, 2, 2, 2, 2], [3, 3, 3, 3], [4, 4, 4, 4]]);
  state.equipment = [{ card: 11, state: "locked", hidden: true }, { card: 6, state: "locked", hidden: true }];
  state.missionState.current = 1;
  state.missionState.numbers = [2, 3, 4];
  expect(projectView(state, "a")?.equipment).toEqual([{ card: null, state: "locked" }, { card: null, state: "locked" }]);
  const previous = run(state, "a", solo(2));
  expect(previous.equipment.every(item => item.hidden)).toBe(true);
  previous.activePlayerId = "a";
  const first = run(previous, "a", solo(1));
  expect(projectView(first, "a")?.equipment).toEqual([{ card: 11, state: "available" }, { card: null, state: "locked" }]);
  expect(first.missionState.current).toBe(3);
  const second = run(first, "b", solo(3));
  expect(second.equipment[1]).toEqual({ card: 6, state: "available" });
});

test("Rhett puts negative setup and detector clues on wires, and cannot use shared equipment", () => {
  const initial = deal(17);
  const [first, second] = hand(initial, "a").filter(w => w.color === "blue");
  const wireIds: [string, string] = [first!.id, second!.id];
  reject(initial, "a", { type: "clue", wireId: first!.id });
  reject(initial, "a", { type: "fakeClues", wireIds, values: [matchKey(first!) as number, 1] });
  const values = [first!, second!].map(w => (matchKey(w) as number) % 12 + 1) as [number, number];
  const setup = run(initial, "a", { type: "fakeClues", wireIds, values });
  expect(projectView(setup, "b")!.stands[0]!.wires.find(w => w.id === first!.id)).toMatchObject({ negative: true, info: values[0] });
  const state = fixture(17, [[1, 1], [2, 3], [4]]);
  state.equipment = [{ card: 2, state: "available" }, { card: 10, state: "available" }];
  reject(state, "a", { type: "equipment", card: 2, wireId: "a0", teammateId: "b" });
  state.activePlayerId = "b";
  const pending = run(state, "b", { type: "dual", keys: [2, 3], targets: ["a0", "a1"], detector: "double", ray: true });
  const failed = run(pending, "a", { type: "choose", wireId: "a1" });
  expect(failed.stands[0]!.wires[1]).toMatchObject({ negative: true, info: 2 });
  const swapped = run(run(failed, "b", { type: "equipment", card: 2, wireId: "b0", teammateId: "a" }), "a", { type: "choose", wireId: "a1" });
  expect(hand(swapped, "b").find(w => w.id === "a1")).toMatchObject({ negative: true, info: 2 });
});

test("BAT-Helping-Hand cycles only unresolved numbers, drops old radar results, and rotates from nominator", () => {
  expect(deal(18).phase).toBe("playing");
  const state = fixture(18, [["red", 2], [2, 2, 3, 3], [1, 1, 1, 1, 2]]);
  state.equipment = [{ card: 8, state: "available", reusable: true }];
  state.missionState.numbers = [1, 2];
  const drawn = run(state, "a", { type: "radarDraw" });
  expect(projectView(drawn, "a")?.missionRules?.radar).toMatchObject({ value: 1, answers: [{ present: false }, { present: false }, { present: true }] });
  const bad = run(drawn, "a", { type: "nominate", playerId: "b" });
  expect(projectView(bad, "c")?.missionRules?.deadlock).toBe(true);
  const nominated = run(drawn, "a", { type: "nominate", playerId: "c" });
  reject(nominated, "a", solo(1));
  reject(nominated, "c", dual(2, "a1"));
  const resolved = run(nominated, "c", solo(1));
  expect(resolved.activePlayerId).toBe("b");
  expect(resolved.equipment[0]!.state).toBe("available");
  expect(projectView(resolved, "a")?.missionRules?.radar?.answers).toBeUndefined();
  expect(resolved.history.some(event => "answers" in event.data)).toBe(false);
  const next = run(run(resolved, "b", { type: "radarDraw" }), "b", { type: "nominate", playerId: "c" });
  const guessed = run(next, "c", dual(2, "a1"));
  const pair = run(guessed, "c", { type: "choose", wireId: "c4" });
  expect(pair.activePlayerId).toBe("a");
  reject(pair, "a", { type: "radarDraw" });
  const clearRed = run(pair, "a", { type: "revealRed" });
  expect(run(clearRed, "b", { type: "radarDraw" }).missionState.radar?.value).toBe(2);
});

test("Mission 19 jumps once, times out late callbacks correctly, and retries reset the timer", () => {
  const start = 1_000;
  const state = finishSetup(deal(19, 2), start);
  const jumpAt = start + 300_000;
  const deadline = start + 600_000;
  expect(projectView(state, "a", start)?.missionRules?.timer).toEqual({ deadline: start + 900_000, serverNow: start });
  expect(advanceClock(state, jumpAt - 1)).toBe(state);
  const jumped = advanceClock(state, jumpAt);
  expect(jumped.timer).toEqual({ deadline });
  expect(advanceClock(jumped, deadline - 1)).toBe(jumped);
  expect(advanceClock(jumped, deadline).outcome).toBe("timeout");
  expect(advanceClock(state, deadline + 1).outcome).toBe("timeout");
  expect(applyCommand(jumped, "a", solo(1), jumped.revision, deadline).ok).toBe(false);
  const retry = retryGame(jumped, 9, 19, deadline);
  expect(retry.captainId).toBe("b");
  expect(retry.timer).toBeUndefined();
  expect(finishSetup(retry, deadline + 1).timer?.jumpAt).toBe(deadline + 300_001);
  const ending = fixture(19, [[1, 1], []]);
  ending.timer = state.timer;
  const won = run(ending, "a", solo(1), jumpAt - 1);
  expect(advanceClock(won, deadline)).toBe(won);
  expect(projectView(won, "a")?.missionRules?.clearNote).toContain("Missions 20–30");
});
