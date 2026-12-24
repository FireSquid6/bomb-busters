import { missionRules, startPlay } from "./missions";
import { shuffle } from "./rules-core";
import type { GameState, MissionConfig, RulesOptions, Wire } from "./types";

export function missionConfig(mission: number, playerCount: number): MissionConfig {
  if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 5) throw new Error("Invalid setup");
  return { mission, ...missionRules(mission).config(playerCount) };
}

/** Deterministic PRNG for reproducible attempts; not for credentials or seat tokens. */
export function seededRandom(seed: number): () => number {
  let current = seed >>> 0;
  return () => {
    current += 0x6d2b79f5;
    let value = Math.imul(current ^ (current >>> 15), current | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SetupOptions {
  mission: number;
  playerIds: string[];
  /** Tests/replays only. Production should inject a cryptographic random source instead. */
  seed?: number;
  /** Fresh independent draws in [0, 1); mutually exclusive with seed. Never sent to clients. */
  random?: () => number;
  captainId?: string;
  now?: number;
  rules?: Partial<RulesOptions>;
}

export function createGame(options: SetupOptions): GameState {
  const { mission, playerIds, seed } = options;
  const config = missionConfig(mission, playerIds.length);
  const definition = missionRules(mission);
  if (new Set(playerIds).size !== playerIds.length || playerIds.some(id => typeof id !== "string" || !id.length)) throw new Error("Invalid setup");
  if ((seed === undefined) === (options.random === undefined) || (seed !== undefined && !Number.isSafeInteger(seed))) throw new Error("Supply exactly one random source");
  const source = options.random ?? seededRandom(seed!);
  const random = () => {
    const value = source();
    if (!Number.isFinite(value) || value < 0 || value >= 1) throw new Error("Invalid random source");
    return value;
  };
  const captainId = options.captainId ?? playerIds[Math.floor(random() * playerIds.length)]!;
  if (!playerIds.includes(captainId)) throw new Error("Invalid setup");
  const start = playerIds.indexOf(captainId);
  const clockwise = [...playerIds.slice(start), ...playerIds.slice(0, start)];
  const stands: GameState["stands"] = [];
  for (const ownerId of clockwise) {
    const count = playerIds.length === 2 || (playerIds.length === 3 && ownerId === captainId) ? 2 : 1;
    for (let index = 0; index < count; index++) stands.push({ id: `s${stands.length + 1}`, ownerId, wires: [] });
  }
  // Opaque IDs are assigned only after shuffling, never derived from a hidden face.
  const deck: Omit<Wire, "id">[] = [];
  const reds: Omit<Wire, "id">[] = [];
  for (let value = 1; value <= config.blueMax; value++) {
    for (let copy = 0; copy < 4; copy++) deck.push({ color: "blue", sortKey: value * 10, status: "uncut", info: null });
  }
  const markers: GameState["markers"] = [];
  for (const color of ["red", "yellow"] as const) {
    const spec = config[color];
    const candidates = shuffle(Array.from({ length: spec.pool }, (_, index) => (index + 1) * 10 + (color === "red" ? 5 : 1)), random).slice(0, spec.candidates);
    for (const sortKey of candidates) markers.push({ color, sortKey, certainty: spec.candidates === spec.included ? "definite" : "possible" });
    for (const sortKey of shuffle(candidates, random).slice(0, spec.included)) {
      (definition.separateReds && color === "red" ? reds : deck).push({ color, sortKey, status: "uncut", info: null });
    }
  }
  const ids = reds.length ? shuffle(Array.from({ length: deck.length + reds.length }, (_, i) => i + 1), random) : null;
  shuffle(deck, random).forEach((wire, i) => stands[i % stands.length]!.wires.push({ ...wire, id: `w${ids?.[i] ?? i + 1}` }));
  const redStands = playerIds.length === 2 ? stands : clockwise.map(owner => stands.find(stand => stand.ownerId === owner)!);
  reds.forEach((wire, i) => redStands[i]!.wires.push({ ...wire, id: `w${ids![deck.length + i]}` }));
  stands.forEach(stand => stand.wires.sort((left, right) => left.sortKey - right.sortKey));
  const equipmentDeck = shuffle(config.equipmentPool, random);
  const state: GameState = {
    revision: 0, config, rules: { doubleDetectorYellow: options.rules?.doubleDetectorYellow ?? true },
    players: playerIds.map(id => ({ id, doubleDetectorUsed: false })), captainId, activePlayerId: captainId,
    phase: "initialClues", stands, markers, equipmentDeck, missionState: { numbers: [] },
    equipment: equipmentDeck.splice(0, playerIds.length).map(card => ({ card, state: "locked" })),
    failures: 0, failureLimit: playerIds.length, validations: [], relations: [], history: [], initialCluePlayers: [],
    pending: null, stabilizer: false, turnTouched: false, outcome: null,
  };
  definition.prepare?.(state, random);
  for (const item of state.equipment) definition.attachEquipment?.(state, item);
  const firstClue = clockwise.find(seat => !definition.skipClue?.(state, seat) && !state.initialCluePlayers.includes(seat));
  if (firstClue) state.activePlayerId = firstClue;
  else startPlay(state, options.now ?? Date.now());
  return state;
}

/** Start a clean attempt; turn order is unchanged and Captain rotates clockwise. */
export function retryGame(previous: GameState, source: number | (() => number), mission = previous.config.mission, now?: number): GameState {
  const playerIds = previous.players.map(player => player.id);
  const randomness = typeof source === "number" ? { seed: source } : { random: source };
  return createGame({ mission, playerIds, ...randomness, captainId: playerIds[(playerIds.indexOf(previous.captainId) + 1) % playerIds.length], rules: previous.rules, now });
}
