import { radarAnswers } from "./equipment";
import { allWires, cutCounts, hand, locate, lose, matchKey, putClue, record, requireRule, shuffle } from "./rules-core";
import type { Command, EquipmentItem, GameState, Key, MissionConfig, MissionView, Wire } from "./types";

type WireSpec = number | readonly [included: number, candidates: number];
type Draw = () => number;
type Counts = Map<Key, number>;
interface Action {
  state: GameState;
  actorId: string;
  command: Command;
  random: Draw;
  nextTurn(): void;
}
interface Mission {
  config(players: number): Omit<MissionConfig, "mission">;
  separateReds?: boolean;
  prepare?(state: GameState, random: Draw): void;
  skipClue?(state: GameState, seat: string): boolean;
  initial?(state: GameState, actor: string, command: Command): boolean;
  clock?: { duration(players: number): number; jump?: { after: number; remaining: number } };
  firstTurn?(state: GameState): void;
  finishTurn?(state: GameState): boolean | void;
  mainActor?(state: GameState): string;
  action?(context: Action): boolean;
  mandatoryReveal?: "tripleRed";
  allowKey?(state: GameState, key: Key, counts: Counts): boolean;
  cutFailure?(state: GameState, actor: string, counts: Counts): "sequence" | undefined;
  hazard?(state: GameState, wire: Wire): boolean;
  dualFailure?(state: GameState, actor: string): "rookie" | undefined;
  clueGuess?(state: GameState, owner: string, guess: Key): Key | undefined;
  allowEquipment?(state: GameState, actor: string, card: number): boolean;
  attachEquipment?(state: GameState, item: EquipmentItem): void;
  manualUnlock?: boolean;
  afterCuts?(state: GameState, counts: Counts): void;
  view?(state: GameState, seat: string, counts: Counts): MissionView;
}
const values = Array.from({ length: 12 }, (_, i) => i + 1);
function wireSpec(spec: WireSpec, pool: number) {
  const [included, candidates] = typeof spec === "number" ? [spec, spec] : spec;
  return { included, candidates, pool };
}
const config = (blueMax: number, red: WireSpec, yellow: WireSpec, equipmentPool = values, redPool = 11, yellowPool = 11) => ({
  blueMax, red: wireSpec(red, redPool), yellow: wireSpec(yellow, yellowPool), equipmentPool: [...equipmentPool],
});
const field = (red: WireSpec, yellow: WireSpec, omit?: number) => config(12, red, yellow,
  [...values, ...(wireSpec(yellow, 11).included ? [13] : [])].filter(card => card !== omit));
const numbers = (random: Draw) => shuffle(values, random);
const twoCaptainSkips = (state: GameState, seat: string) => state.players.length === 2 && seat === state.captainId;
const captainRole = (state: GameState, name: string, detail: string) => ({ playerId: state.captainId, name, detail });
const onlyRed = (state: GameState, seat: string) => {
  const own = hand(state, seat);
  return own.length > 0 && own.every(wire => wire.color === "red");
};

function sequence(needed: number, deadlockLoses = false): Omit<Mission, "config"> {
  const progress = (state: GameState, counts: Counts) => {
    const [a, b] = state.missionState.sequence!;
    return (counts.get(a!) ?? 0) < needed ? 0 : (counts.get(b!) ?? 0) < needed ? 1 : 2;
  };
  const allowKey = (state: GameState, key: Key, counts: Counts) => typeof key !== "number" || state.missionState.sequence!.indexOf(key) <= progress(state, counts);
  return {
    allowKey,
    cutFailure: deadlockLoses ? (state, seat, counts) => sequenceDeadlock(state, seat, allowKey, counts) ? "sequence" : undefined : undefined,
    prepare(state, random) { state.missionState.sequence = numbers(random).slice(0, 3); },
    view(state, seat, counts) {
      const index = progress(state, counts);
      return {
        sequence: state.missionState.sequence!.map((value, position) => position < index ? null : value),
        progress: index, sequenceCuts: needed, blockedKeys: state.missionState.sequence!.slice(index + 1), deadlockLoses,
        ...(state.phase === "playing" && seat === state.activePlayerId && sequenceDeadlock(state, seat, allowKey, counts) ? { deadlock: true } : {}),
      };
    },
  };
}
function sequenceDeadlock(state: GameState, seat: string, allowKey: NonNullable<Mission["allowKey"]>, counts: Counts) {
  const own = hand(state, seat);
  return own.length > 0 && own.every(wire => wire.color !== "red" && !allowKey(state, matchKey(wire) as Key, counts));
}
function mayClaim(state: GameState, seat: string) {
  return state.phase === "playing" && !state.activePlayerId && !state.pending && hand(state, seat).length > 0
    && (state.players.length === 2 || state.missionState.previous !== seat || !state.players.some(player => player.id !== seat && hand(state, player.id).length));
}
const advanceVisible = (state: GameState) => { state.missionState.current = state.missionState.numbers.shift(); };
const minutes = (count: number) => count * 60_000;

const missions: Record<number, Mission> = {
  1: { config: () => config(6, 0, 0, []) },
  2: { config: () => config(8, 0, 2, [], 11, 7) },
  3: { config: () => config(10, 1, 0, values.slice(0, 10), 9) },
  4: { config: n => config(12, 1, n === 2 ? 4 : 2) },
  5: { config: n => config(12, n === 2 ? 2 : 1, [2, 3]) },
  6: { config: n => config(12, n === 2 ? 2 : 1, 4) },
  7: { config: n => config(12, [1, n === 2 ? 3 : 2], 0) },
  8: { config: n => config(12, [1, n === 2 ? 3 : 2], n === 2 ? 4 : [2, 3]) },
  9: { config: n => n === 2 ? field(2, 4) : field(1, 2), ...sequence(2, true) },
  10: {
    config: () => field(1, 4, 11), clock: { duration: n => minutes(n === 2 ? 12 : 15) },
    firstTurn(state) { state.activePlayerId = ""; },
    finishTurn(state) {
      state.missionState.previous = state.activePlayerId;
      state.activePlayerId = "";
      return true;
    },
    action({ state, actorId, command }) {
      if (command.type !== "claimTurn") return false;
      requireRule(mayClaim(state, actorId));
      state.activePlayerId = actorId;
      record(state, null, "turn", { playerId: actorId });
      return true;
    },
    view: (state, seat) => ({ freeOrder: true, mayClaim: mayClaim(state, seat) }),
  },
  11: {
    config: n => field(0, n === 2 ? 4 : 2), skipClue: twoCaptainSkips,
    prepare(state, random) { state.missionState.current = numbers(random)[0]; },
    hazard: (state, wire) => matchKey(wire) === state.missionState.current,
    allowKey: (state, key) => key !== state.missionState.current,
    view: state => ({ number: state.missionState.current, numberKind: "hazard", blockedKeys: [state.missionState.current!] }),
  },
  12: {
    config: n => field(n === 2 ? 2 : 1, 4),
    prepare(state, random) { state.missionState.numbers = numbers(random); },
    attachEquipment(state, item) { item.cover = state.missionState.numbers.shift(); },
  },
  13: {
    config: () => field(3, 0), separateReds: true, skipClue: twoCaptainSkips, mandatoryReveal: "tripleRed",
    prepare(state, random) {
      state.missionState.absence = [];
      // Returning yellow tokens and redrawing is equivalent to drawing from the numbered pool only.
      const tokens = shuffle([...values, ...values], random);
      for (const seat of new Set(state.stands.map(stand => stand.ownerId))) {
        if (twoCaptainSkips(state, seat)) continue;
        const value = tokens.pop()!;
        const wire = hand(state, seat).find(wire => matchKey(wire) === value);
        if (wire) putClue(state, seat, wire, value);
        else {
          state.missionState.absence.push({ playerId: seat, value });
          record(state, seat, "absentAtSetup", { value });
        }
        state.initialCluePlayers.push(seat);
      }
    },
    action({ state, actorId, command, nextTurn }) {
      if (command.type !== "tripleRed") return false;
      requireRule(actorId === state.activePlayerId && hand(state, actorId).length && !state.stabilizer);
      requireRule(allWires(state).some(wire => wire.color === "red" && wire.status === "uncut"));
      const wires = command.wireIds.map(id => locate(state, id).wire);
      requireRule(wires.every(wire => wire.status === "uncut"));
      if (wires.some(wire => wire.color !== "red")) lose(state, "red");
      else {
        wires.forEach(wire => { wire.status = "revealedRed"; });
        record(state, actorId, "revealRed", { wireIds: command.wireIds });
        nextTurn();
      }
      return true;
    },
    view: state => ({ revealAction: "tripleRed", redTriple: allWires(state).some(w => w.color === "red" && w.status === "uncut"), absence: state.missionState.absence }),
  },
  14: {
    config: n => n === 2 ? field(3, 4) : field(2, [2, 3]),
    dualFailure: (state, actor) => actor === state.captainId ? "rookie" : undefined,
    allowEquipment: (state, actor, card) => card !== 9 || actor !== state.captainId,
    view: state => ({ role: captainRole(state, "Rookie", "Failed Dual Cuts detonate; no Stabilizer.") }),
  },
  15: {
    config: n => field([n === 2 ? 2 : 1, 3], 0), manualUnlock: true,
    prepare(state, random) {
      state.missionState.numbers = numbers(random);
      advanceVisible(state);
    },
    attachEquipment(_state, item) { item.hidden = true; },
    afterCuts(state, counts) {
      if (counts.get(state.missionState.current!) !== 4) return;
      const item = state.equipment.find(entry => entry.hidden);
      if (item) {
        delete item.hidden;
        item.state = "available";
        record(state, null, "unlocked", { card: item.card });
      }
      do { advanceVisible(state); } while (counts.get(state.missionState.current!) === 4);
    },
    view: state => ({ number: state.missionState.current, numberKind: "unlock" }),
  },
  16: { config: n => n === 2 ? field(2, 4) : field(1, [2, 3]), ...sequence(4) },
  17: {
    config: n => field(n === 2 ? 3 : [2, 3], 0),
    initial(state, actor, command) {
      if (actor !== state.captainId) return false;
      requireRule(command.type === "fakeClues");
      const own = hand(state, actor);
      command.wireIds.forEach((id, index) => {
        const wire = own.find(candidate => candidate.id === id);
        const value = command.values[index]!;
        requireRule(wire?.color === "blue" && matchKey(wire) !== value);
        putClue(state, actor, wire, value, true);
      });
      return true;
    },
    clueGuess: (state, owner, guess) => owner === state.captainId ? guess : undefined,
    allowEquipment: (state, actor) => actor !== state.captainId,
    view: (state, seat) => ({ role: captainRole(state, "Rhett Herrings", "Places negative clues and cannot activate shared equipment."), fakeClues: state.phase === "initialClues" && seat === state.captainId }),
  },
  18: {
    config: n => config(12, n === 2 ? 3 : 2, 0, []), skipClue: () => true,
    prepare(state, random) {
      state.equipment = [{ card: 8, state: "available", reusable: true }];
      state.missionState.numbers = numbers(random);
      state.missionState.radar = { spent: [] };
    },
    allowEquipment: () => false, // Radar is activated by the turn's draw, not by a separate query.
    mainActor(state) { return onlyRed(state, state.activePlayerId) ? state.activePlayerId : state.missionState.radar!.nominee ?? ""; },
    allowKey: (state, key) => key === state.missionState.radar!.value,
    finishTurn(state) {
      const radar = state.missionState.radar!;
      if (radar.value !== undefined && cutCounts(state).get(radar.value) !== 4) radar.spent.push(radar.value);
      state.missionState.radar = { spent: radar.spent };
    },
    afterCuts(state, counts) {
      state.missionState.numbers = state.missionState.numbers.filter(value => counts.get(value) !== 4);
      const radar = state.missionState.radar!;
      radar.spent = radar.spent.filter(value => counts.get(value) !== 4);
    },
    action({ state, actorId, command, random }) {
      if (command.type !== "radarDraw" && command.type !== "nominate") return false;
      requireRule(actorId === state.activePlayerId && !onlyRed(state, actorId));
      const radar = state.missionState.radar!;
      if (command.type === "radarDraw") {
        requireRule(radar.value === undefined);
        if (!state.missionState.numbers.length) {
          state.missionState.numbers = shuffle(radar.spent, random);
          radar.spent = [];
        }
        const value = state.missionState.numbers.shift();
        requireRule(value !== undefined);
        radar.value = value;
        radar.answers = radarAnswers(state, value);
        record(state, actorId, "radarDraw");
      } else {
        requireRule(radar.value !== undefined && !radar.nominee && hand(state, command.playerId).length);
        radar.nominee = command.playerId;
        record(state, actorId, "nominate", { playerId: command.playerId });
      }
      return true;
    },
    view(state) {
      if (state.phase !== "playing") return { radar: {} };
      const { value, answers, nominee } = state.missionState.radar!;
      return {
        radar: { value, answers: answers?.map(answer => ({ ...answer })), nominee },
        deadlock: !!nominee && !answers!.some(answer => answer.present && state.stands.find(stand => stand.id === answer.standId)?.ownerId === nominee),
      };
    },
  },
  19: {
    config: () => field(1, [2, 3]),
    clock: { duration: () => minutes(15), jump: { after: minutes(5), remaining: minutes(5) } },
    view: state => state.phase === "won" ? { clearNote: "You unlocked the Missions 20–30 box. Those missions are not in this playtest." } : {},
  },
};

export function missionRules(id: number): Mission {
  if (!Number.isInteger(id) || !Object.hasOwn(missions, id)) throw new Error("Invalid setup");
  return missions[id]!;
}

export function isHazard(state: GameState, wire: Wire) {
  return wire.color === "red" || !!missionRules(state.config.mission).hazard?.(state, wire);
}

export function startPlay(state: GameState, now: number) {
  const mission = missionRules(state.config.mission);
  state.phase = "playing";
  state.activePlayerId = state.captainId;
  mission.firstTurn?.(state);
  if (mission.clock) {
    const { duration, jump } = mission.clock;
    state.timer = { deadline: now + duration(state.players.length), ...(jump ? { jumpAt: now + jump.after } : {}) };
  }
  if (state.activePlayerId) record(state, null, "turn", { playerId: state.activePlayerId });
}