import { parseCommand } from "./commands";
import type { Command, CommandResult, GameState, Key, Stand, Wire } from "./types";

function requireRule(condition: unknown): asserts condition {
  if (!condition) throw new InvalidCommand();
}
class InvalidCommand extends Error {}
const matchKey = (wire: Wire): Key | "red" => wire.color === "blue" ? wire.sortKey / 10 : wire.color;
const allWires = (state: GameState) => state.stands.flatMap(stand => stand.wires);
const hand = (state: GameState, ownerId: string) => state.stands.filter(stand => stand.ownerId === ownerId).flatMap(stand => stand.wires).filter(wire => wire.status === "uncut");
function locate(state: GameState, id: string): { stand: Stand; wire: Wire } {
  const stand = state.stands.find(candidate => candidate.wires.some(wire => wire.id === id));
  requireRule(stand);
  return { stand, wire: stand.wires.find(wire => wire.id === id)! };
}
function record(state: GameState, actorId: string | null, event: string, data: Record<string, unknown> = {}) {
  state.history.push({ sequence: state.history.length + 1, actorId, event, data });
}
function useCard(state: GameState, card: number) {
  const equipment = state.equipment.find(item => item.card === card);
  requireRule(equipment?.state === "available");
  equipment.state = "used";
}
function lose(state: GameState, reason: "skull" | "red") {
  state.phase = "lost";
  state.outcome = reason;
  state.pending = null;
  record(state, null, "lost", { reason });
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
function bookkeeping(state: GameState) {
  for (let value = 1; value <= state.config.blueMax; value++) {
    const count = allWires(state).filter(wire => matchKey(wire) === value && wire.status === "cut").length;
    const card = state.equipment.find(item => item.card === value);
    if (count >= 2 && card?.state === "locked") {
      card.state = "available";
      record(state, null, "unlocked", { card: value });
    }
    if (count === 4 && !state.validations.includes(value)) {
      state.validations.push(value);
      record(state, null, "validated", { value });
    }
  }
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
function selectActor(state: GameState, actorId: string, targetId: string) {
  const target = locate(state, targetId).wire;
  const options = hand(state, actorId).filter(wire => matchKey(wire) === matchKey(target)).map(wire => wire.id);
  requireRule(options.length);
  // Keep the prompt even for one option so its existence cannot reveal copy counts.
  state.pending = { kind: "actor", ownerId: actorId, actorId, targetId, options };
}
function clue(state: GameState, actorId: string, id: string) {
  const wire = locate(state, id).wire;
  const key = matchKey(wire);
  requireRule(key !== "red");
  wire.info = key;
  record(state, actorId, "clue", { wireId: id, key });
}
function dual(state: GameState, actorId: string, command: Extract<Command, { type: "dual" }>) {
  const { keys, targets, detector } = command;
  requireRule(keys.length === (command.ray ? 2 : 1));
  const own = hand(state, actorId);
  requireRule(keys.every(key => own.some(wire => matchKey(wire) === key)));
  const locations = targets.map(id => locate(state, id));
  const targetStand = locations[0]!.stand;
  requireRule(targetStand.ownerId !== actorId && locations.every(item => item.stand.id === targetStand.id && item.wire.status === "uncut"));
  const player = state.players.find(item => item.id === actorId)!;
  if (detector === "double") {
    requireRule(!player.doubleDetectorUsed && targets.length === 2 && (state.rules.doubleDetectorYellow || !keys.includes("yellow")));
    player.doubleDetectorUsed = true;
  } else if (detector === "triple" || detector === "super") {
    requireRule(!keys.includes("yellow"));
    requireRule(detector === "triple" ? targets.length === 3 : targets.length === targetStand.wires.filter(wire => wire.status === "uncut").length);
    useCard(state, detector === "triple" ? 3 : 5);
  } else requireRule(targets.length === 1);
  if (command.ray) useCard(state, 10);
  if (command.stabilizer) {
    requireRule(!state.turnTouched && !state.stabilizer);
    useCard(state, 9);
    state.stabilizer = true;
  }
  record(state, actorId, "dual", { keys, targets, detector: detector ?? null, ray: !!command.ray, protected: state.stabilizer });
  state.turnTouched = true;
  const matches = locations.filter(item => keys.includes(matchKey(item.wire) as Key)).map(item => item.wire.id);
  if (matches.length) {
    // Every successful detector asks its owner, even with one match; observers
    // must not infer that a second candidate also matched from a prompt appearing.
    if (detector) state.pending = { kind: "target", ownerId: targetStand.ownerId, actorId, options: matches };
    else selectActor(state, actorId, matches[0]!);
    return;
  }
  const nonRed = locations.filter(item => item.wire.color !== "red").map(item => item.wire.id);
  if (!nonRed.length && !state.stabilizer) { lose(state, "red"); return; }
  if (!state.stabilizer) state.failures++;
  record(state, actorId, "failed", { protected: state.stabilizer, failures: state.failures });
  if (state.failures >= state.failureLimit) { lose(state, "skull"); return; }
  if (!nonRed.length) {
    record(state, actorId, "protectedRed", { wireIds: targets });
    nextTurn(state);
  } else if (detector) {
    state.pending = { kind: "clue", ownerId: targetStand.ownerId, actorId, options: nonRed };
  } else {
    clue(state, targetStand.ownerId, nonRed[0]!);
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
function equipment(state: GameState, actorId: string, command: Extract<Command, { type: "equipment" }>) {
  useCard(state, command.card);
  switch (command.card) {
    case 1: case 12: {
      const [first, second] = command.wireIds.map(id => locate(state, id)) as [ReturnType<typeof locate>, ReturnType<typeof locate>];
      requireRule(first.stand.ownerId === actorId && first.stand.id === second.stand.id);
      requireRule(Math.abs(first.stand.wires.indexOf(first.wire) - first.stand.wires.indexOf(second.wire)) === 1);
      requireRule(!(first.wire.status !== "uncut" && second.wire.status !== "uncut"));
      const equal = command.card === 12;
      requireRule((matchKey(first.wire) === matchKey(second.wire)) === equal);
      state.relations.push({ wireIds: command.wireIds, equal });
      record(state, actorId, "relation", { wireIds: command.wireIds, equal });
      break;
    }
    case 2: {
      requireRule(command.teammateId !== actorId && hand(state, command.teammateId).length);
      requireRule(hand(state, actorId).some(wire => wire.id === command.wireId));
      state.pending = { kind: "exchange", ownerId: command.teammateId, actorId, ownWireId: command.wireId, options: hand(state, command.teammateId).map(wire => wire.id) };
      // The initiating selection stays private until both selections are committed.
      record(state, actorId, "exchangeRequested", { teammateId: command.teammateId });
      break;
    }
    case 4: {
      const own = hand(state, actorId).find(wire => wire.id === command.wireId);
      requireRule(own?.color === "blue");
      clue(state, actorId, command.wireId);
      break;
    }
    case 6:
      state.failures = Math.max(0, state.failures - 1);
      record(state, actorId, "rewind", { failures: state.failures });
      break;
    case 7:
      for (const id of command.playerIds) {
        const player = state.players.find(item => item.id === id);
        requireRule(player?.doubleDetectorUsed);
        player.doubleDetectorUsed = false;
      }
      record(state, actorId, "batteries", { playerIds: command.playerIds });
      break;
    case 8:
      record(state, actorId, "radar", { value: command.value, answers: state.stands.map(stand => ({ standId: stand.id, present: stand.wires.some(wire => wire.status === "uncut" && matchKey(wire) === command.value) })) });
      break;
    case 9:
      requireRule(state.activePlayerId === actorId && !state.turnTouched && !state.stabilizer);
      state.stabilizer = true;
      record(state, actorId, "stabilizer");
      break;
    case 11:
      requireRule(state.activePlayerId === actorId && !state.stabilizer && command.playerId !== actorId && hand(state, command.playerId).length);
      record(state, actorId, "coffee", { playerId: command.playerId });
      nextTurn(state, command.playerId);
      return;
  }
  if (state.activePlayerId === actorId) state.turnTouched = true;
}
function choose(state: GameState, actorId: string, wireId: string) {
  const pending = state.pending;
  requireRule(pending && pending.ownerId === actorId && pending.options.includes(wireId));
  switch (pending.kind) {
    case "target": selectActor(state, pending.actorId, wireId); break;
    case "actor": cutPair(state, pending.actorId, wireId, pending.targetId); break;
    case "clue": clue(state, actorId, wireId); nextTurn(state); break;
    case "exchange": exchange(state, pending.actorId, pending.ownWireId, wireId); break;
  }
}
function execute(state: GameState, actorId: string, command: Command) {
  requireRule(state.phase === "initialClues" || state.phase === "playing");
  if (state.pending) {
    requireRule(command.type === "choose");
    choose(state, actorId, command.wireId);
    return;
  }
  if (state.phase === "initialClues") {
    requireRule(state.activePlayerId === actorId && command.type === "clue");
    const own = hand(state, actorId).find(wire => wire.id === command.wireId);
    requireRule(own?.color === "blue");
    clue(state, actorId, own.id);
    state.initialCluePlayers.push(actorId);
    if (state.initialCluePlayers.length === state.players.length) {
      state.phase = "playing";
      state.activePlayerId = state.captainId;
      record(state, null, "turn", { playerId: state.captainId });
    } else {
      const index = state.players.findIndex(player => player.id === actorId);
      state.activePlayerId = state.players[(index + 1) % state.players.length]!.id;
    }
    return;
  }
  // An armed Stabilizer commits this turn to its ensuing Dual Cut.
  if (state.stabilizer && actorId === state.activePlayerId) requireRule(command.type === "dual" || command.type === "equipment" || command.type === "revealRed");
  const own = hand(state, actorId);
  if (state.activePlayerId === actorId && own.length && own.every(wire => wire.color === "red")) requireRule(command.type === "revealRed");
  if (command.type === "equipment") {
    equipment(state, actorId, command);
    return;
  }
  requireRule(state.activePlayerId === actorId);
  requireRule(own.length);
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
      requireRule(own.every(wire => wire.color === "red"));
      own.forEach(wire => { wire.status = "revealedRed"; });
      record(state, actorId, "revealRed", { wireIds: own.map(wire => wire.id) });
      nextTurn(state);
      break;
    default: requireRule(false);
  }
}

/** Atomic transition. seatId comes from trusted server session identity, never a command field. */
export function applyCommand(state: GameState, seatId: string, input: unknown, expectedRevision = state.revision): CommandResult {
  const command = parseCommand(input);
  if (!command || expectedRevision !== state.revision || !state.players.some(player => player.id === seatId)) return { ok: false, error: "invalid-command" };
  const next = structuredClone(state);
  try {
    execute(next, seatId, command);
    next.revision++;
    return { ok: true, state: next };
  } catch (error) {
    if (!(error instanceof InvalidCommand)) throw error;
    return { ok: false, error: "invalid-command" };
  }
}
