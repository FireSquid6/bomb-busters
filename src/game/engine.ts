import { parseCommand } from "./commands";
import { equipmentCards, type EquipmentContext } from "./equipment";
import { isHazard, missionRules, startPlay } from "./missions";
import { allWires, cutCounts, hand, InvalidCommand, locate, lose, matchKey, putClue, record, requireRule } from "./rules-core";
import type { Command, CommandResult, EquipmentItem, GameState, Key, Stand, Wire } from "./types";

function equipmentContext(state: GameState, actorId: string): EquipmentContext {
  const mission = missionRules(state.config.mission);
  return {
    state, actorId, requireRule,
    useCard(card) {
      const item = state.equipment.find(item => item.card === card);
      requireRule(item?.state === "available" && mission.allowEquipment?.(state, actorId, card) !== false);
      if (!item.reusable) item.state = "used";
    },
    record(event, data) { record(state, actorId, event, data); },
    clue(id) { clue(state, actorId, id); },
    nextTurn(chosen) { nextTurn(state, chosen); },
    drawEquipment(count) {
      const drawn: EquipmentItem[] = state.equipmentDeck.splice(0, count).map(card => ({ card, state: "locked" }));
      for (const item of drawn) mission.attachEquipment?.(state, item);
      state.equipment.push(...drawn);
      record(state, actorId, "equipmentDrawn", { cards: drawn.filter(item => !item.hidden).map(item => item.card) });
      unlockEquipment(state, cutCounts(state));
    },
  };
}
function nextTurn(state: GameState, chosenId?: string) {
  state.pending = null;
  state.stabilizer = false;
  state.turnTouched = false;
  if (allWires(state).every(wire => wire.status !== "uncut")) {
    state.phase = "won";
    state.outcome = "cleared";
    record(state, null, "won");
    return;
  }
  if (missionRules(state.config.mission).finishTurn?.(state)) return;
  if (chosenId) state.activePlayerId = chosenId;
  else {
    const start = state.players.findIndex(player => player.id === state.activePlayerId);
    for (let offset = 1; offset <= state.players.length; offset++) {
      const candidate = state.players[(start + offset) % state.players.length]!.id;
      if (hand(state, candidate).length) { state.activePlayerId = candidate; break; }
    }
  }
  record(state, null, "turn", { playerId: state.activePlayerId });
}
function unlockEquipment(state: GameState, counts: Map<Key, number>) {
  if (missionRules(state.config.mission).manualUnlock) return;
  for (const item of state.equipment) {
    if (item.cover !== undefined && (counts.get(item.cover) ?? 0) >= 2) delete item.cover;
    const trigger = equipmentCards[item.card]!.unlockKey;
    if (item.state === "locked" && item.cover === undefined && (counts.get(trigger) ?? 0) >= 2) {
      item.state = "available";
      record(state, null, "unlocked", { card: item.card });
    }
  }
}
function bookkeeping(state: GameState) {
  const counts = cutCounts(state);
  unlockEquipment(state, counts);
  for (let value = 1; value <= state.config.blueMax; value++) {
    if (counts.get(value) === 4 && !state.validations.includes(value)) {
      state.validations.push(value);
      record(state, null, "validated", { value });
    }
  }
  missionRules(state.config.mission).afterCuts?.(state, counts);
}
function cutPair(state: GameState, actorId: string, ownId: string, targetId: string) {
  const own = locate(state, ownId).wire;
  const target = locate(state, targetId).wire;
  requireRule(own.status === "uncut" && target.status === "uncut" && matchKey(own) === matchKey(target));
  own.status = "cut";
  target.status = "cut";
  record(state, actorId, "cut", { wireIds: [ownId, targetId], key: matchKey(own) });
  bookkeeping(state);
  nextTurn(state);
}
function selectActor(state: GameState, actorId: string, targetId: string, ownWireIds?: string[]) {
  const target = locate(state, targetId).wire;
  const options = hand(state, actorId).filter(wire => matchKey(wire) === matchKey(target)).map(wire => wire.id);
  const preselected = ownWireIds?.find(id => options.includes(id));
  if (preselected) { cutPair(state, actorId, preselected, targetId); return; }
  requireRule(options.length);
  // Declaration-only commands always prompt, even with one option.
  state.pending = { kind: "actor", ownerId: actorId, actorId, targetId, options };
}
function clue(state: GameState, actorId: string, id: string, guess?: Key) {
  const wire = locate(state, id).wire;
  const key = matchKey(wire);
  requireRule(key !== "red");
  const negative = guess === undefined ? undefined : missionRules(state.config.mission).clueGuess?.(state, actorId, guess);
  putClue(state, actorId, wire, negative ?? key, negative !== undefined);
}
function dual(state: GameState, actorId: string, command: Extract<Command, { type: "dual" }>) {
  const { keys, targets, detector, ownWireIds } = command;
  requireRule(keys.length === (command.ray ? 2 : 1));
  const own = hand(state, actorId);
  requireRule(keys.every((key, index) => own.some(wire => matchKey(wire) === key
    && (!ownWireIds || (wire.id === ownWireIds[index] && !isHazard(state, wire))))));
  const locations = targets.map(id => locate(state, id));
  const targetStand = locations[0]!.stand;
  requireRule(targetStand.ownerId !== actorId && locations.every(item => item.stand.id === targetStand.id && item.wire.status === "uncut"));
  const player = state.players.find(item => item.id === actorId)!;
  const ctx = equipmentContext(state, actorId);
  if (detector === "double") {
    requireRule(!player.doubleDetectorUsed && targets.length === 2 && (state.rules.doubleDetectorYellow || !keys.includes("yellow")));
    player.doubleDetectorUsed = true;
  } else if (detector === "triple" || detector === "super") {
    equipmentCards[detector === "triple" ? 3 : 5]!.applyDual!(ctx, command, targetStand);
  } else requireRule(targets.length === 1);
  if (command.ray) equipmentCards[10]!.applyDual!(ctx, command, targetStand);
  if (command.stabilizer) equipmentCards[9]!.applyDual!(ctx, command, targetStand);
  record(state, actorId, "dual", { keys, targets, detector: detector ?? null, ray: !!command.ray, protected: state.stabilizer });
  state.turnTouched = true;
  const matches = locations.filter(item => !isHazard(state, item.wire) && keys.includes(matchKey(item.wire) as Key)).map(item => item.wire.id);
  if (matches.length) {
    // Always ask the target owner for detector choices, regardless of match count.
    if (detector) state.pending = { kind: "target", ownerId: targetStand.ownerId, actorId, options: matches, ownWireIds };
    else selectActor(state, actorId, matches[0]!, ownWireIds);
    return;
  }
  const failure = missionRules(state.config.mission).dualFailure?.(state, actorId);
  if (failure) { lose(state, failure); return; }
  const nonRed = locations.filter(item => !isHazard(state, item.wire)).map(item => item.wire.id);
  if (!nonRed.length && !state.stabilizer) { lose(state, "red"); return; }
  if (!state.stabilizer) state.failures++;
  record(state, actorId, "failed", { protected: state.stabilizer, failures: state.failures });
  if (state.failures >= state.failureLimit) { lose(state, "skull"); return; }
  if (!nonRed.length) {
    record(state, actorId, "protectedRed", { wireIds: targets });
    nextTurn(state);
  } else if (detector) {
    state.pending = { kind: "clue", ownerId: targetStand.ownerId, actorId, options: nonRed, guess: keys[0]! };
  } else {
    clue(state, targetStand.ownerId, nonRed[0]!, keys[0]!);
    nextTurn(state);
  }
}
function exchange(state: GameState, actorId: string, ownId: string, otherId: string) {
  const own = locate(state, ownId);
  const other = locate(state, otherId);
  const fromOwn = own.stand.wires.indexOf(own.wire);
  const fromOther = other.stand.wires.indexOf(other.wire);
  own.stand.wires.splice(fromOwn, 1);
  other.stand.wires.splice(fromOther, 1);
  const insert = (stand: Stand, wire: Wire) => {
    const index = stand.wires.findIndex(candidate => candidate.sortKey > wire.sortKey);
    stand.wires.splice(index === -1 ? stand.wires.length : index, 0, wire);
  };
  insert(own.stand, other.wire);
  insert(other.stand, own.wire);
  state.relations = state.relations.filter(relation => {
    const first = locate(state, relation.wireIds[0]);
    const second = locate(state, relation.wireIds[1]);
    return first.stand.id === second.stand.id && Math.abs(first.stand.wires.indexOf(first.wire) - first.stand.wires.indexOf(second.wire)) === 1;
  });
  record(state, actorId, "exchange", { moves: [
    { wireId: ownId, fromStand: own.stand.id, fromIndex: fromOwn, toStand: other.stand.id, toIndex: other.stand.wires.indexOf(own.wire) },
    { wireId: otherId, fromStand: other.stand.id, fromIndex: fromOther, toStand: own.stand.id, toIndex: own.stand.wires.indexOf(other.wire) },
  ] });
  state.pending = null;
}
function choose(state: GameState, actorId: string, wireId: string) {
  const pending = state.pending;
  requireRule(pending && pending.ownerId === actorId && pending.options.includes(wireId));
  switch (pending.kind) {
    case "target": selectActor(state, pending.actorId, wireId, pending.ownWireIds); break;
    case "actor": cutPair(state, pending.actorId, wireId, pending.targetId); break;
    case "clue": clue(state, actorId, wireId, pending.guess); nextTurn(state); break;
    case "exchange": exchange(state, pending.actorId, pending.ownWireId, wireId); break;
  }
}
function execute(state: GameState, actorId: string, command: Command, now: number, random: () => number) {
  const mission = missionRules(state.config.mission);
  requireRule(state.phase === "initialClues" || state.phase === "playing");
  if (state.pending) {
    requireRule(command.type === "choose");
    choose(state, actorId, command.wireId);
    return;
  }
  if (state.phase === "initialClues") {
    requireRule(state.activePlayerId === actorId);
    if (!mission.initial?.(state, actorId, command)) {
      requireRule(command.type === "clue");
      const own = hand(state, actorId).find(wire => wire.id === command.wireId);
      requireRule(own?.color === "blue");
      clue(state, actorId, own.id);
    }
    state.initialCluePlayers.push(actorId);
    const index = state.players.findIndex(player => player.id === actorId);
    const clockwise = [...state.players.slice(index + 1), ...state.players.slice(0, index)];
    const next = clockwise.find(player => !mission.skipClue?.(state, player.id) && !state.initialCluePlayers.includes(player.id));
    if (next) state.activePlayerId = next.id;
    else startPlay(state, now);
    return;
  }
  // An armed Stabilizer commits this turn to its ensuing Dual Cut.
  if (state.stabilizer && actorId === state.activePlayerId) requireRule(command.type === "dual" || command.type === "equipment" || command.type === "revealRed");
  const own = hand(state, actorId);
  const hazardsOnly = own.length > 0 && own.every(wire => isHazard(state, wire));
  if (state.activePlayerId === actorId && hazardsOnly) requireRule(command.type === (mission.mandatoryReveal ?? "revealRed"));
  if (mission.action?.({ state, actorId, command, random, nextTurn: () => nextTurn(state) })) return;
  if (command.type === "equipment") {
    const activate = equipmentCards[command.card]?.activate;
    requireRule(activate);
    activate(equipmentContext(state, actorId), command);
    return;
  }
  requireRule((mission.mainActor?.(state) ?? state.activePlayerId) === actorId && own.length);
  if ((mission.cutFailure || mission.allowKey) && (command.type === "dual" || command.type === "solo")) {
    const counts = cutCounts(state);
    const failure = mission.cutFailure?.(state, actorId, counts);
    if (failure) { lose(state, failure); return; }
    const keys = command.type === "dual" ? command.keys : [command.key];
    requireRule(keys.every(key => mission.allowKey?.(state, key, counts) !== false));
  }
  switch (command.type) {
    case "dual": dual(state, actorId, command); break;
    case "solo": {
      const remaining = allWires(state).filter(wire => wire.status === "uncut" && matchKey(wire) === command.key);
      requireRule(remaining.length >= 2 && remaining.every(wire => own.includes(wire)));
      remaining.forEach(wire => { wire.status = "cut"; });
      record(state, actorId, "solo", { key: command.key, wireIds: remaining.map(wire => wire.id) });
      bookkeeping(state);
      nextTurn(state);
      break;
    }
    case "revealRed":
      requireRule(!mission.mandatoryReveal && actorId === state.activePlayerId && hazardsOnly);
      own.forEach(wire => { wire.status = "revealedRed"; });
      record(state, actorId, "revealRed", { wireIds: own.map(wire => wire.id) });
      nextTurn(state);
      break;
    default: requireRule(false);
  }
}

/** Returns the input unchanged when no scheduled transition is due. */
export function advanceClock(state: GameState, now: number): GameState {
  const timer = state.timer;
  if (state.phase !== "playing" || !timer || now < (timer.jumpAt ?? timer.deadline)) return state;
  const next = structuredClone(state);
  if (timer.jumpAt !== undefined) {
    const jump = missionRules(state.config.mission).clock!.jump!;
    next.timer = { deadline: timer.jumpAt + jump.remaining };
  }
  if (now >= next.timer!.deadline) lose(next, "timeout");
  next.revision++;
  return next;
}

const freshDraw = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;

/** Atomic transition. seatId comes from trusted server session identity, never a command field. */
export function applyCommand(state: GameState, seatId: string, input: unknown, expectedRevision = state.revision, now = Date.now(), random = freshDraw): CommandResult {
  const command = parseCommand(input);
  if (!command || expectedRevision !== state.revision || advanceClock(state, now) !== state || !state.players.some(player => player.id === seatId)) return { ok: false, error: "invalid-command" };
  const next = structuredClone(state);
  try {
    execute(next, seatId, command, now, random);
    next.revision++;
    return { ok: true, state: next };
  } catch (error) {
    if (!(error instanceof InvalidCommand)) throw error;
    return { ok: false, error: "invalid-command" };
  }
}
