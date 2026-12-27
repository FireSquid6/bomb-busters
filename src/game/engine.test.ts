import { describe, expect, test } from "bun:test";
import { applyCommand, createGame, missionConfig, parseCommand, projectView, retryGame, seededRandom } from "./index";
import type { GameState, Key, Wire } from "./types";

type Face = number | `y${number}` | `r${number}`;
function fixture(hands: Face[][]): GameState {
  const playerIds = hands.map((_, index) => `p${index + 1}`);
  const state = createGame({ mission: 8, playerIds, seed: 42, captainId: "p1" });
  let count = 0;
  state.stands = hands.map((faces, index) => ({
    id: `s${index + 1}`, ownerId: playerIds[index]!,
    wires: faces.map(face => ({
      id: `tile${++count}`, color: typeof face === "number" ? "blue" : face.startsWith("y") ? "yellow" : "red",
      sortKey: typeof face === "number" ? face * 10 : Number(face.slice(1)), status: "uncut", info: null,
    } as Wire)).sort((left, right) => left.sortKey - right.sortKey),
  }));
  state.phase = "playing";
  state.equipment = Array.from({ length: 12 }, (_, index) => ({ card: index + 1, state: "available" }));
  return state;
}
function wire(state: GameState, owner: string, face: Face, occurrence = 0): string {
  const color = typeof face === "number" ? "blue" : face.startsWith("y") ? "yellow" : "red";
  const sortKey = typeof face === "number" ? face * 10 : Number(face.slice(1));
  return state.stands.filter(stand => stand.ownerId === owner).flatMap(stand => stand.wires).filter(tile => tile.color === color && tile.sortKey === sortKey)[occurrence]!.id;
}
function send(state: GameState, seat: string, command: unknown): GameState {
  const result = applyCommand(state, seat, command);
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("Expected valid command");
  return result.state;
}
function rejected(state: GameState, seat: string, command: unknown) {
  const before = structuredClone(state);
  expect(applyCommand(state, seat, command)).toEqual({ ok: false, error: "invalid-command" });
  expect(state).toEqual(before);
}
function resolve(state: GameState): GameState {
  while (state.pending) state = send(state, state.pending.ownerId, { type: "choose", wireId: state.pending.options[0] });
  return state;
}
function ownKey(tile: Wire): Key | "red" { return tile.color === "blue" ? tile.sortKey / 10 : tile.color; }

describe("mission setup matrix", () => {
  for (let mission = 1; mission <= 8; mission++) {
    for (let count = 2; count <= 5; count++) {
      test(`mission ${mission}, ${count} players`, () => {
        const playerIds = Array.from({ length: count }, (_, index) => `p${index + 1}`);
        let state = createGame({ mission, playerIds, seed: 912, captainId: "p2" });
        expect(state).toEqual(createGame({ mission, playerIds, seed: 912, captainId: "p2" }));
        const config = missionConfig(mission, count);
        expect(state.stands).toHaveLength(count < 4 ? 4 : count);
        expect(state.stands.filter(stand => stand.ownerId === "p2")).toHaveLength(count < 4 ? 2 : 1);
        const wires = state.stands.flatMap(stand => stand.wires);
        expect(new Set(wires.map(tile => tile.id)).size).toBe(wires.length);
        expect(wires.filter(tile => tile.color === "blue")).toHaveLength(config.blueMax * 4);
        for (const color of ["red", "yellow"] as const) {
          expect(wires.filter(tile => tile.color === color)).toHaveLength(config[color].included);
          expect(state.markers.filter(marker => marker.color === color)).toHaveLength(config[color].candidates);
          expect(state.markers.filter(marker => marker.color === color).every(marker => marker.certainty === (config[color].included === config[color].candidates ? "definite" : "possible"))).toBe(true);
        }
        const sizes = state.stands.map(stand => stand.wires.length);
        expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
        for (const stand of state.stands) expect(stand.wires.map(tile => tile.sortKey)).toEqual(stand.wires.map(tile => tile.sortKey).sort((left, right) => left - right));
        expect(state.failureLimit).toBe(count);
        expect(state.equipment).toHaveLength(mission < 3 ? 0 : count);
        if (mission === 3) expect(state.equipment.every(card => card.card <= 10)).toBe(true);
        for (let index = 0; index < count; index++) {
          const seat = state.activePlayerId;
          const target = state.stands.filter(stand => stand.ownerId === seat).flatMap(stand => stand.wires).find(tile => tile.color === "blue")!;
          const other = playerIds.find(id => id !== seat)!;
          rejected(state, other, { type: "clue", wireId: target.id });
          state = send(state, seat, { type: "clue", wireId: target.id });
        }
        expect(state.phase).toBe("playing");
        expect(state.activePlayerId).toBe("p2");
        expect(state.history.filter(entry => entry.event === "clue")).toHaveLength(count);
        expect(state.stands.flatMap(stand => stand.wires).filter(tile => tile.info !== null)).toHaveLength(count);
      });
    }
  }
  test("exact mission overrides, not self-referential totals", () => {
    const expected = [[6,0,0,0,0],[8,0,0,2,2],[10,1,1,0,0],[12,1,1,4,4],[12,2,2,2,3],[12,2,2,4,4],[12,1,3,0,0],[12,1,3,4,4]];
    expected.forEach(([blue, red, redCandidates, yellow, yellowCandidates], index) => {
      const config = missionConfig(index + 1, 2);
      expect([config.blueMax, config.red.included, config.red.candidates, config.yellow.included, config.yellow.candidates]).toEqual([blue,red,redCandidates,yellow,yellowCandidates]);
    });
    expect(missionConfig(8, 3).yellow).toMatchObject({ included: 2, candidates: 3 });
    expect(missionConfig(7, 5).red).toMatchObject({ included: 1, candidates: 2 });
    expect(missionConfig(2, 4).yellow.pool).toBe(7);
    expect(missionConfig(3, 4).red.pool).toBe(9);
  });
  test("injected draw source is independent of seeded mode and accepted by retry", () => {
    const settings = { mission: 8, playerIds: ["a","b","c"], captainId: "a" };
    let draws = 0;
    const source = seededRandom(53);
    const state = createGame({ ...settings, random: () => { draws++; return source(); } });
    expect(draws).toBeGreaterThan(50);
    expect(state).toEqual(createGame({ ...settings, seed: 53 }));
    expect(state).not.toHaveProperty("seed");
    expect(state).not.toHaveProperty("random");
    const retry = retryGame(state, seededRandom(76));
    expect(retry).toEqual(createGame({ ...settings, captainId: "b", seed: 76 }));
    expect(() => createGame(settings)).toThrow();
    expect(() => createGame({ ...settings, seed: 1, random: () => 0.5 })).toThrow();
    for (const value of [NaN, Infinity, -0.1, 1]) expect(() => createGame({ ...settings, random: () => value })).toThrow();
  });
  test("invalid setups and retry reset", () => {
    expect(() => createGame({ mission: 20, playerIds: ["a", "b"], seed: 1 })).toThrow();
    expect(() => createGame({ mission: 1, playerIds: ["a", "a"], seed: 1 })).toThrow();
    expect(() => createGame({ mission: 1, playerIds: ["a", "b"], seed: 1, captainId: "x" })).toThrow();
    const state = fixture([[1], [2]]);
    state.failures = 1;
    state.phase = "lost";
    state.players[0]!.doubleDetectorUsed = true;
    const retry = retryGame(state, 8);
    expect(retry.captainId).toBe("p2");
    expect(retry.phase).toBe("initialClues");
    expect(retry.failures).toBe(0);
    expect(retry.history).toEqual([]);
    expect(retry.players.every(player => !player.doubleDetectorUsed)).toBe(true);
    expect(retry.equipment.every(card => card.state === "locked")).toBe(true);
  });
});

describe("cuts, turns, history", () => {
  test("pair unlocks; fourth cut validates; stable positions and chronological history", () => {
    let state = fixture([[5,5], [5,5], [8]]);
    state.equipment.find(card => card.card === 5)!.state = "locked";
    const ids = state.stands.map(stand => stand.wires.map(tile => tile.id));
    state = resolve(send(state, "p1", { type: "dual", keys: [5], targets: [wire(state, "p2", 5)] }));
    expect(state.stands.flatMap(stand => stand.wires).filter(tile => tile.status === "cut")).toHaveLength(2);
    expect(state.equipment.find(card => card.card === 5)!.state).toBe("available");
    expect(state.validations).not.toContain(5);
    expect(state.failures).toBe(0);
    state = resolve(send(state, "p2", { type: "dual", keys: [5], targets: [wire(state, "p1", 5, 1)] }));
    expect(state.validations).toContain(5);
    expect(state.stands.map(stand => stand.wires.map(tile => tile.id))).toEqual(ids);
    expect(state.activePlayerId).toBe("p3");
    expect(state.history.map(entry => entry.sequence)).toEqual(state.history.map((_, index) => index + 1));
  });
  test("preselected own wire cuts on a match and must belong to the actor with the declared value", () => {
    const state = fixture([[5,5,6], [5,7]]);
    const ownWireId = wire(state,"p1",5,1);
    const target = wire(state,"p2",5);
    const command = { type:"dual", keys:[5], targets:[target], ownWireIds:[ownWireId] };
    for (const ownWireIds of [[target], [wire(state,"p1",6)], [], [ownWireId, wire(state,"p1",5)]]) {
      rejected(state,"p1",{ ...command, ownWireIds });
    }
    const next = send(state,"p1",command);
    expect(next.pending).toBeNull();
    expect(next.stands[0]!.wires.filter(tile => tile.status === "cut").map(tile => tile.id)).toEqual([ownWireId]);
    expect(next.activePlayerId).toBe("p2");
  });
  test("wrong blue reveals only target, no actor position; final failure has no clue", () => {
    let state = fixture([[5,5], [6,6]]);
    const target = wire(state, "p2", 6);
    const before = structuredClone(state);
    state = send(state, "p1", { type: "dual", keys: [5], targets: [target], ownWireIds: [wire(state,"p1",5)] });
    expect(before.failures).toBe(0);
    expect(state.failures).toBe(1);
    expect(state.stands[1]!.wires[0]!.info).toBe(6);
    expect(state.stands[0]!.wires.every(tile => tile.info === null && tile.status === "uncut")).toBe(true);
    expect(JSON.stringify(state.history)).not.toContain(wire(state, "p1", 5));
    state = send(state, "p2", { type: "dual", keys: [6], targets: [wire(state, "p1", 5)] });
    expect(state.phase).toBe("lost");
    expect(state.outcome).toBe("skull");
    expect(state.stands[0]!.wires[0]!.info).toBeNull();
    rejected(state, "p1", { type: "equipment", card: 6 });
  });
  test("yellow decimals match, wrong yellow is category only", () => {
    let state = fixture([["y11",1], ["y91",2]]);
    state = resolve(send(state, "p1", { type: "dual", keys: ["yellow"], targets: [wire(state, "p2", "y91")] }));
    expect(state.stands.flatMap(stand => stand.wires).filter(tile => tile.status === "cut")).toHaveLength(2);
    let wrong = fixture([[1], ["y91",2]]);
    wrong = send(wrong, "p1", { type: "dual", keys: [1], targets: [wire(wrong, "p2", "y91")] });
    expect(wrong.stands[1]!.wires.find(tile => tile.color === "yellow")!.info).toBe("yellow");
    expect(JSON.stringify(wrong.history)).not.toContain("91");
  });
  test("solo requires every remaining copy across own stands", () => {
    let state = fixture([[5,5], [5,5], [8]]);
    rejected(state, "p1", { type: "solo", key: 5 });
    state.stands[1]!.wires.forEach(tile => { tile.status = "cut"; });
    state = send(state, "p1", { type: "solo", key: 5 });
    expect(state.validations).toContain(5);
    let four = fixture([[4,4,4,4], [8]]);
    four.equipment.find(card => card.card === 4)!.state = "locked";
    four = send(four, "p1", { type: "solo", key: 4 });
    expect(four.validations).toContain(4);
    expect(four.equipment.find(card => card.card === 4)!.state).toBe("available");
    let yellow = fixture([["y11","y21"], ["y31","y41"]]);
    rejected(yellow, "p1", { type: "solo", key: "yellow" });
    yellow.stands[1]!.wires.forEach(tile => { tile.status = "cut"; });
    yellow = send(yellow, "p1", { type: "solo", key: "yellow" });
    expect(yellow.phase).toBe("won");
  });
  test("red loses immediately, all-red safe only on owner's turn, empty seats skipped", () => {
    let state = fixture([[1], ["r15",1], ["r25"]]);
    const loss = send(state, "p1", { type: "dual", keys: [1], targets: [wire(state, "p2", "r15")] });
    expect(loss.outcome).toBe("red");
    rejected(state, "p3", { type: "revealRed" });
    rejected(state, "p1", { type: "revealRed" });
    state = resolve(send(state, "p1", { type: "dual", keys: [1], targets: [wire(state, "p2", 1)] }));
    expect(state.phase).toBe("playing");
    expect(state.activePlayerId).toBe("p2");
    state = send(state, "p2", { type: "revealRed" });
    expect(state.activePlayerId).toBe("p3");
    state = send(state, "p3", { type: "revealRed" });
    expect(state.phase).toBe("won");
    expect(state.stands[1]!.wires.find(tile => tile.color === "red")!.status).toBe("revealedRed");
  });
});

describe("detector choices and protections", () => {
  test("ray and detector keep preselected wires private until the target owner picks a match", () => {
    let state = fixture([[5,5,6,6], [5,6,7], [3]]);
    const ownWireIds = [wire(state,"p1",5,1), wire(state,"p1",6,1)];
    const targets = [wire(state,"p2",5), wire(state,"p2",6)];
    state = send(state,"p1",{ type:"dual", keys:[5,6], targets, ownWireIds, ray:true, detector:"double" });
    expect(projectView(state,"p2")!.pending).toEqual({ownerId:"p2",options:targets});
    expect(JSON.stringify(projectView(state,"p3")!.history)).not.toContain(ownWireIds[1]!);
    state = send(state,"p2",{ type:"choose", wireId:targets[1] });
    expect(state.pending).toBeNull();
    expect(state.history.find(entry => entry.event === "cut")!.data.wireIds).toEqual([ownWireIds[1],targets[1]]);
  });
  test("two matches are private, owner chooses, actor chooses own copy, ability consumed once", () => {
    let state = fixture([[5,5,1], [5,5,2], [3]]);
    const targetIds = [wire(state, "p2", 5), wire(state, "p2", 5, 1)];
    state = send(state, "p1", { type: "dual", keys: [5], targets: targetIds, detector: "double" });
    expect(state.players[0]!.doubleDetectorUsed).toBe(true);
    expect(projectView(state, "p1")!.pending).toEqual({ ownerId: "p2" });
    expect(projectView(state, "p3")!.pending).toEqual({ ownerId: "p2" });
    expect(projectView(state, "p2")!.pending).toEqual({ ownerId: "p2", options: targetIds });
    rejected(state, "p1", { type: "choose", wireId: targetIds[0] });
    rejected(state, "p3", { type: "equipment", card: 6 });
    state = send(state, "p2", { type: "choose", wireId: targetIds[1] });
    expect(state.pending!.ownerId).toBe("p1");
    expect(projectView(state, "p2")!.pending).toEqual({ ownerId: "p1" });
    state = send(state, "p1", { type: "choose", wireId: wire(state, "p1", 5, 1) });
    const other = projectView(state, "p3")!.stands[1]!.wires.find(tile => tile.id === targetIds[0])!;
    expect(other.face).toBeUndefined();
    expect(other.info).toBeNull();
    expect(state.history.filter(entry => entry.event === "cut")[0]!.data.wireIds).toEqual([wire(state, "p1", 5, 1), targetIds[1]]);
    state.activePlayerId = "p1";
    rejected(state, "p1", { type: "dual", keys: [5], targets: [targetIds[0],wire(state, "p2", 2)], detector: "double" });
  });
  test("red plus wrong blue gives blue clue; all red loses; correct match outranks red", () => {
    let state = fixture([[1,1], ["r15",2]]);
    state = resolve(send(state, "p1", { type: "dual", keys: [1], targets: [wire(state, "p2", "r15"),wire(state, "p2", 2)], detector: "double" }));
    expect(state.failures).toBe(1);
    expect(state.stands[1]!.wires.find(tile => tile.color === "blue")!.info).toBe(2);
    expect(state.stands[1]!.wires.find(tile => tile.color === "red")!.info).toBeNull();
    let red = fixture([[1], ["r15","r25"]]);
    red = send(red, "p1", { type: "dual", keys: [1], targets: red.stands[1]!.wires.map(tile => tile.id), detector: "double" });
    expect(red.outcome).toBe("red");
    let match = fixture([[1], ["r15",1]]);
    match = resolve(send(match, "p1", { type: "dual", keys: [1], targets: match.stands[1]!.wires.map(tile => tile.id), detector: "double" }));
    expect(match.outcome).toBeNull();
    expect(match.failures).toBe(0);
  });
  test("failure owner chooses non-red clue without exposing other candidates", () => {
    let state = fixture([[1], [2,3,"r45"]]);
    state = send(state, "p1", { type: "dual", keys: [1], targets: state.stands[1]!.wires.map(tile => tile.id), detector: "triple" });
    expect(state.pending!.options).toEqual([wire(state, "p2", 2), wire(state, "p2", 3)]);
    rejected(state, "p2", { type: "choose", wireId: wire(state, "p2", "r45") });
    expect(projectView(state, "p1")!.pending).toEqual({ ownerId: "p2" });
    state = send(state, "p2", { type: "choose", wireId: wire(state, "p2", 3) });
    expect(state.stands[1]!.wires.find(tile => tile.sortKey === 30)!.info).toBe(3);
    expect(state.failures).toBe(1);
  });
  test("all-red protected detectors do not explode, consume modifiers, and leave red for its owner", () => {
    for (const detector of ["double", "triple", "super"] as const) {
      let state = fixture([[1], detector === "double" ? ["r15","r25"] : ["r15","r25","r35"]]);
      state = send(state, "p1", { type: "dual", keys: [1], targets: state.stands[1]!.wires.map(tile => tile.id), detector, stabilizer: true });
      expect(state.phase).toBe("playing");
      expect(state.failures).toBe(0);
      expect(state.pending).toBeNull();
      expect(state.stands[1]!.wires.every(tile => tile.status === "uncut" && tile.info === null)).toBe(true);
      state = send(state, "p2", { type: "revealRed" });
      expect(state.activePlayerId).toBe("p1");
    }
  });
  test("Double permits yellow by default and can be disabled", () => {
    let state = fixture([["y11"], ["y91",1]]);
    const command = { type: "dual", keys: ["yellow"], targets: state.stands[1]!.wires.map(tile => tile.id), detector: "double" };
    const disabled = structuredClone(state);
    disabled.rules.doubleDetectorYellow = false;
    rejected(disabled, "p1", command);
    state = resolve(send(state, "p1", command));
    expect(state.stands[0]!.wires[0]!.status).toBe("cut");
  });
  test("Stabilizer suppresses dial and red loss; terminal cannot be rewound", () => {
    let state = fixture([[1], ["r15",2]]);
    state = send(state, "p1", { type: "equipment", card: 9 });
    state = send(state, "p1", { type: "dual", keys: [1], targets: [wire(state, "p2", "r15")] });
    expect(state.failures).toBe(0);
    expect(state.phase).toBe("playing");
    expect(state.history.some(entry => entry.event === "protectedRed")).toBe(true);
    expect(state.stands[1]!.wires.find(tile => tile.color === "red")!.info).toBeNull();
    let wrong = fixture([[1], [2]]);
    wrong = send(wrong, "p1", { type: "dual", keys: [1], targets: [wire(wrong, "p2", 2)], stabilizer: true });
    expect(wrong.failures).toBe(0);
    expect(wrong.stands[1]!.wires[0]!.info).toBe(2);
    expect(wrong.stabilizer).toBe(false);
    let tooLate = fixture([[1], [2]]);
    tooLate = send(tooLate, "p1", { type: "equipment", card: 8, value: 1 });
    rejected(tooLate, "p1", { type: "equipment", card: 9 });
  });
});

describe("all twelve numbered equipment cards", () => {
  test("mandatory red reveal outranks armed protection after a teammate swap", () => {
    let state = fixture([[1], ["r15"]]);
    state = send(state, "p1", { type: "equipment", card: 9 });
    state = send(state, "p2", { type: "equipment", card: 2, wireId: wire(state, "p2", "r15"), teammateId: "p1" });
    state = resolve(state);
    expect(state.stabilizer).toBe(true);
    rejected(state, "p1", { type: "equipment", card: 6 });
    state = send(state, "p1", { type: "revealRed" });
    expect(state.stabilizer).toBe(false);
    expect(state.activePlayerId).toBe("p2");
  });
  test("labels use adjacency, own stands, match categories, at most one cut tile", () => {
    let state = fixture([[1,1,2,"y31","y91"], [1,2]]);
    state.stands[0]!.wires[0]!.status = "cut";
    state = send(state, "p1", { type: "equipment", card: 12, wireIds: [wire(state, "p1", 1),wire(state, "p1", 1, 1)] });
    expect(state.relations[0]!.equal).toBe(true);
    state = send(state, "p1", { type: "equipment", card: 1, wireIds: [wire(state, "p1", 1, 1),wire(state, "p1", 2)] });
    expect(state.relations[1]!.equal).toBe(false);
    const fresh = fixture([[1,1,2,"y31","y91"], [1,2]]);
    rejected(fresh, "p1", { type: "equipment", card: 1, wireIds: [wire(fresh, "p1", "y31"),wire(fresh, "p1", "y91")] });
    rejected(fresh, "p1", { type: "equipment", card: 12, wireIds: [wire(fresh, "p1", 1),wire(fresh, "p1", 2)] });
    rejected(fresh, "p1", { type: "equipment", card: 1, wireIds: [wire(fresh, "p2", 1),wire(fresh, "p2", 2)] });
    let yellow = fixture([["y11","y91"], [1]]);
    yellow = send(yellow, "p1", { type: "equipment", card: 12, wireIds: yellow.stands[0]!.wires.map(tile => tile.id) });
    expect(yellow.relations[0]!.equal).toBe(true);
  });
  test("Walkie-Talkies private selection, sorted insertion, preserved clues and relation history", () => {
    let state = fixture([[1,2,3,4],["r15",5],[6]]);
    state = send(state, "p1", { type: "equipment", card: 1, wireIds: [wire(state, "p1", 1),wire(state, "p1", 2)] });
    state.stands[0]!.wires[0]!.info = 1;
    const ownId = wire(state, "p1", 1);
    const otherId = wire(state, "p2", "r15");
    state = send(state, "p1", { type: "equipment", card: 2, wireId: ownId, teammateId: "p2" });
    expect(projectView(state, "p3")!.pending).toEqual({ ownerId: "p2" });
    expect(JSON.stringify(state.history)).not.toContain(`"ownWireId"`);
    rejected(state, "p1", { type: "choose", wireId: otherId });
    state = send(state, "p2", { type: "choose", wireId: otherId });
    expect(state.stands[0]!.wires[0]!.id).toBe(otherId);
    expect(state.stands[1]!.wires[0]!.id).toBe(ownId);
    expect(state.stands[1]!.wires[0]!.info).toBe(1);
    expect(state.relations).toEqual([]);
    expect(state.history.some(entry => entry.event === "relation")).toBe(true);
    expect(state.activePlayerId).toBe("p1");
    expect(projectView(state, "p3")!.stands.flatMap(stand => stand.wires).find(tile => tile.id === otherId)!.face).toBeUndefined();
  });
  test("Triple and Super with ray; cardinality and blue restriction", () => {
    let triple = fixture([[1,2], [3,2,"r45",4]]);
    triple = resolve(send(triple, "p1", { type: "dual", keys: [1,2], targets: triple.stands[1]!.wires.slice(0,3).map(tile => tile.id), detector: "triple", ray: true }));
    expect(triple.equipment.find(card => card.card === 3)!.state).toBe("used");
    expect(triple.equipment.find(card => card.card === 10)!.state).toBe("used");
    expect(triple.stands[0]!.wires.find(tile => tile.sortKey === 20)!.status).toBe("cut");
    let superState = fixture([[1], [2,3,1,"r45",4]]);
    const targets = superState.stands[1]!.wires.map(tile => tile.id);
    rejected(superState, "p1", { type: "dual", keys: [1], targets: targets.slice(0,3), detector: "super" });
    superState = resolve(send(superState, "p1", { type: "dual", keys: [1], targets, detector: "super" }));
    expect(superState.equipment.find(card => card.card === 5)!.state).toBe("used");
    const yellow = fixture([["y11",1], ["y21",2,3]]);
    for (const detector of ["triple","super"]) rejected(yellow, "p1", { type: "dual", keys: [1,"yellow"], targets: yellow.stands[1]!.wires.map(tile => tile.id), detector, ray: true });
  });
  test("Super plus ray can select either declared value, never a nonmatching red", () => {
    let state = fixture([[1,2], [1,2,"r35"], [4]]);
    const first = wire(state, "p2", 1);
    const second = wire(state, "p2", 2);
    state = send(state, "p1", { type: "dual", keys: [1,2], targets: state.stands[1]!.wires.map(tile => tile.id), detector: "super", ray: true });
    expect(state.pending!.options).toEqual([first,second]);
    state = send(state, "p2", { type: "choose", wireId: second });
    expect(state.pending!.options).toEqual([wire(state, "p1", 2)]);
    state = resolve(state);
    expect(state.stands[1]!.wires.find(tile => tile.id === first)!.status).toBe("uncut");
    expect(state.stands[1]!.wires.find(tile => tile.id === second)!.status).toBe("cut");
  });
  test("Post-It blue only and Rewinder clamps", () => {
    let state = fixture([[1,"y11"], [2]]);
    rejected(state, "p1", { type: "equipment", card: 4, wireId: wire(state, "p1", "y11") });
    state = send(state, "p1", { type: "equipment", card: 4, wireId: wire(state, "p1", 1) });
    expect(state.stands[0]!.wires[0]!.info).toBe(1);
    state = send(state, "p2", { type: "equipment", card: 6 });
    expect(state.failures).toBe(0);
    const failures = fixture([[1],[2]]);
    failures.failures = 1;
    expect(send(failures, "p1", { type: "equipment", card: 6 }).failures).toBe(0);
  });
  test("Batteries restores one or two used abilities; unused selection rolls back all changes", () => {
    let state = fixture([[1],[2],[3]]);
    state.players[0]!.doubleDetectorUsed = true;
    rejected(state, "p3", { type: "equipment", card: 7, playerIds: ["p1","p2"] });
    state.players[1]!.doubleDetectorUsed = true;
    state = send(state, "p3", { type: "equipment", card: 7, playerIds: ["p1","p2"] });
    expect(state.players.every(player => !player.doubleDetectorUsed)).toBe(true);
    rejected(state, "p3", { type: "equipment", card: 7, playerIds: ["p1"] });
  });
  test("General Radar answers per stand, including two stands, at time of use", () => {
    let state = fixture([[1,2],[2],[3]]);
    state.stands.push({ id: "extra", ownerId: "p1", wires: [{ id: "extraWire", color: "blue", sortKey: 20, status: "uncut", info: null }] });
    state = send(state, "p2", { type: "equipment", card: 8, value: 1 });
    expect(state.history.at(-1)!.data.answers).toEqual([{ standId: "s1", present: true },{ standId: "s2", present: false },{ standId: "s3", present: false },{ standId: "extra", present: false }]);
  });
  test("ray needs two different owned keys, supports yellow plus Double", () => {
    let state = fixture([[1,"y11"], ["y91",2]]);
    rejected(state, "p1", { type: "dual", keys: [1,3], targets: [wire(state, "p2", 2)], ray: true });
    rejected(state, "p1", { type: "dual", keys: [1,1], targets: [wire(state, "p2", 2)], ray: true });
    state = resolve(send(state, "p1", { type: "dual", keys: [1,"yellow"], targets: state.stands[1]!.wires.map(tile => tile.id), detector: "double", ray: true }));
    expect(state.stands[0]!.wires.find(tile => tile.color === "yellow")!.status).toBe("cut");
  });
  test("failed combined modifier validation rolls back all consumption and clues", () => {
    const state = fixture([[1,2], [1,2,3]]);
    state.equipment.find(card => card.card === 10)!.state = "locked";
    rejected(state, "p1", { type: "dual", keys: [1,2], targets: state.stands[1]!.wires.slice(0,2).map(tile => tile.id), detector: "double", ray: true });
    expect(state.players[0]!.doubleDetectorUsed).toBe(false);
    expect(state.history).toEqual([]);
    const afterEquipment = send(state, "p1", { type: "equipment", card: 8, value: 1 });
    rejected(afterEquipment, "p1", { type: "dual", keys: [1], targets: state.stands[1]!.wires.map(tile => tile.id), detector: "triple", stabilizer: true });
    expect(afterEquipment.equipment.find(card => card.card === 3)!.state).toBe("available");
  });
  test("Coffee selects another nonempty seat then clockwise resumes", () => {
    let state = fixture([[1,1],[2,2],[3,3],[4,4]]);
    rejected(state, "p2", { type: "equipment", card: 11, playerId: "p3" });
    rejected(state, "p1", { type: "equipment", card: 11, playerId: "p1" });
    state = send(state, "p1", { type: "equipment", card: 11, playerId: "p3" });
    expect(state.activePlayerId).toBe("p3");
    state = send(state, "p3", { type: "solo", key: 3 });
    expect(state.activePlayerId).toBe("p4");
    state = send(state, "p4", { type: "solo", key: 4 });
    expect(state.activePlayerId).toBe("p1");
  });
  test("locked/used equipment rejected and empty players can use between-turn equipment", () => {
    const state = fixture([[1],[2]]);
    state.equipment.find(card => card.card === 6)!.state = "locked";
    rejected(state, "p1", { type: "equipment", card: 6 });
    state.equipment.find(card => card.card === 6)!.state = "used";
    rejected(state, "p1", { type: "equipment", card: 6 });
    state.stands[1]!.wires[0]!.status = "cut";
    expect(send(state, "p2", { type: "equipment", card: 8, value: 1 }).history.at(-1)!.event).toBe("radar");
  });
});

describe("untrusted commands and redaction", () => {
  test("strict JSON shapes, unknown values and stale revisions", () => {
    const bad: unknown[] = [null, [], 1, "solo", {}, { type: "solo", key: "red" }, { type: "solo", key: 1.5 }, { type: "solo", key: 13 }, { type: "solo", key: 1, actorId: "p2" }, { type: "equipment", card: 14 }, { type: "equipment", card: 7, playerIds: [] }, { type: "dual", keys: [1], targets: [] }, { type: "dual", keys: [1], targets: ["a","a"] }, { type: "dual", keys: [1], targets: ["a"], ray: "yes" }, { type: "equipment", card: 8, value: NaN }];
    const state = fixture([[1],[2]]);
    for (const input of bad) { expect(parseCommand(input)).toBeNull(); rejected(state, "p1", input); }
    expect(applyCommand(state, "p1", { type: "equipment", card: 6 }, -1)).toEqual({ ok: false, error: "invalid-command" });
    rejected(state, "stranger", { type: "equipment", card: 6 });
    rejected(state, "p2", { type: "solo", key: 2 });
    rejected(state, "p1", { type: "dual", keys: [1], targets: ["nonexistent"] });
    rejected(state, "p1", { type: "dual", keys: [1], targets: [wire(state, "p1", 1)] });
    rejected(state, "p1", { type: "choose", wireId: wire(state, "p1", 1) });
  });
  test("non-owner target legality never depends on hidden face and IDs do not encode faces", () => {
    const state = fixture([[1],[2,3,"r45"]]);
    for (const target of state.stands[1]!.wires) {
      const result = applyCommand(state, "p1", { type: "dual", keys: [1], targets: [target.id] });
      expect(result.ok).toBe(true);
    }
    const hiddenState = createGame({ mission: 8, playerIds: ["a","b","c"], seed: 195 });
    const view = projectView(hiddenState, "a")!;
    expect(projectView(hiddenState, "unknown")).toBeNull();
    for (const stand of view.stands) {
      for (const tile of stand.wires) {
        expect(tile.id).toMatch(/^w\d+$/);
        expect(Object.keys(tile).sort()).toEqual((stand.ownerId === "a" ? ["id","status","info","face"] : ["id","status","info"]).sort());
      }
    }
    expect(view).not.toHaveProperty("config");
    expect(view).not.toHaveProperty("rules");
    expect(view).not.toHaveProperty("seed");
    view.stands[0]!.wires[0]!.info = 12;
    expect(hiddenState.stands[0]!.wires[0]!.info).toBeNull();
  });
  test("prompt presence cannot expose number of matching targets or own copies", () => {
    const twoTargets = fixture([[5,5,1], [5,5,2], [3]]);
    const oneTarget = structuredClone(twoTargets);
    oneTarget.stands[1]!.wires[1]!.sortKey = 60;
    const detector = { type: "dual", keys: [5], targets: [wire(twoTargets, "p2", 5),wire(twoTargets, "p2", 5, 1)], detector: "double" };
    const both = send(twoTargets, "p1", detector);
    const one = send(oneTarget, "p1", detector);
    expect(both.pending!.options).toHaveLength(2);
    expect(one.pending!.options).toHaveLength(1);
    expect(projectView(both, "p3")).toEqual(projectView(one, "p3"));
    const oneOwn = structuredClone(twoTargets);
    oneOwn.stands[0]!.wires.find(tile => tile.id === wire(twoTargets, "p1", 5, 1))!.sortKey = 60;
    const ordinary = { type: "dual", keys: [5], targets: [wire(twoTargets, "p2", 5)] };
    const severalOwn = send(twoTargets, "p1", ordinary);
    const singleOwn = send(oneOwn, "p1", ordinary);
    expect(severalOwn.pending!.options).toHaveLength(2);
    expect(singleOwn.pending!.options).toHaveLength(1);
    expect(projectView(severalOwn, "p2")).toEqual(projectView(singleOwn, "p2"));
  });
  test("detector targets must be one teammate stand and all uncut", () => {
    const state = fixture([[1,1],[1,2],[1,3]]);
    rejected(state, "p1", { type: "dual", keys: [1], targets: [wire(state,"p2",1), wire(state,"p3",1)], detector: "double" });
    state.stands[1]!.wires[0]!.status = "cut";
    rejected(state, "p1", { type: "dual", keys: [1], targets: state.stands[1]!.wires.map(tile => tile.id), detector: "double" });
  });
  for (const count of [2,3,4,5]) test(`complete attempts preserve invariants, ${count} seats`, () => {
    for (let mission = 1; mission <= 8; mission++) {
      let state = createGame({ mission, playerIds: ["a","b","c","d","e"].slice(0,count), seed: 100 + mission, captainId: "a" });
      while (state.phase === "initialClues") {
        const target = state.stands.filter(stand => stand.ownerId === state.activePlayerId).flatMap(stand => stand.wires).find(tile => tile.color === "blue")!;
        state = send(state, state.activePlayerId, { type: "clue", wireId: target.id });
      }
      const ids = state.stands.map(stand => stand.wires.map(tile => tile.id));
      for (let action = 0; action < 100 && state.phase === "playing"; action++) {
        const own = state.stands.filter(stand => stand.ownerId === state.activePlayerId).flatMap(stand => stand.wires).filter(tile => tile.status === "uncut");
        if (own.every(tile => tile.color === "red")) state = send(state, state.activePlayerId, { type: "revealRed" });
        else {
          const actorWire = own.find(tile => tile.color !== "red")!;
          const key = ownKey(actorWire) as Key;
          const target = state.stands.filter(stand => stand.ownerId !== state.activePlayerId).flatMap(stand => stand.wires).find(tile => tile.status === "uncut" && ownKey(tile) === key);
          state = target ? resolve(send(state, state.activePlayerId, { type: "dual", keys: [key], targets: [target.id] })) : send(state, state.activePlayerId, { type: "solo", key });
        }
        expect(state.failures).toBe(0);
        expect(state.stands.map(stand => stand.wires.map(tile => tile.id))).toEqual(ids);
        for (const seat of state.players) {
          const view = projectView(state, seat.id)!;
          for (const stand of view.stands.filter(stand => stand.ownerId !== seat.id)) expect(stand.wires.filter(tile => tile.status === "uncut").every(tile => tile.face === undefined)).toBe(true);
        }
      }
      expect(state.phase).toBe("won");
      expect(state.validations).toHaveLength(state.config.blueMax);
    }
  });
});
