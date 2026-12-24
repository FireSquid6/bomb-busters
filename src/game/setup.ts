import type { GameState, MissionConfig, RulesOptions, Wire } from "./types";

export function missionConfig(mission: number, playerCount: number): MissionConfig {
  if (!Number.isInteger(mission) || mission < 1 || mission > 8 || !Number.isInteger(playerCount) || playerCount < 2 || playerCount > 5) {
    throw new Error("Invalid setup");
  }
  const two = playerCount === 2;
  const blueMax = mission === 1 ? 6 : mission === 2 ? 8 : mission === 3 ? 10 : 12;
  const redCount = mission < 3 ? 0 : (mission === 5 || mission === 6) && two ? 2 : 1;
  const yellowCount = mission === 2 ? 2 : mission === 4 ? (two ? 4 : 2) : mission === 5 ? 2 : mission === 6 ? 4 : mission === 8 ? (two ? 4 : 2) : 0;
  return {
    mission, blueMax,
    red: { included: redCount, candidates: mission >= 7 ? (two ? 3 : 2) : redCount, pool: mission === 3 ? 9 : 11 },
    yellow: { included: yellowCount, candidates: mission === 5 || (mission === 8 && !two) ? 3 : yellowCount, pool: mission === 2 ? 7 : 11 },
    equipmentPool: mission < 3 ? [] : Array.from({ length: mission === 3 ? 10 : 12 }, (_, index) => index + 1),
  };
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

function shuffle<T>(items: T[], random: () => number): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other]!, result[index]!];
  }
  return result;
}

export interface SetupOptions {
  mission: number;
  playerIds: string[];
  /** Tests/replays only. Production should inject a cryptographic random source instead. */
  seed?: number;
  /** Fresh independent draws in [0, 1); mutually exclusive with seed. Never sent to clients. */
  random?: () => number;
  captainId?: string;
  rules?: Partial<RulesOptions>;
}

export function createGame(options: SetupOptions): GameState {
  const { mission, playerIds, seed } = options;
  const config = missionConfig(mission, playerIds.length);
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
  for (let value = 1; value <= config.blueMax; value++) {
    for (let copy = 0; copy < 4; copy++) deck.push({ color: "blue", sortKey: value * 10, status: "uncut", info: null });
  }
  const markers: GameState["markers"] = [];
  for (const color of ["red", "yellow"] as const) {
    const spec = config[color];
    const candidates = shuffle(Array.from({ length: spec.pool }, (_, index) => (index + 1) * 10 + (color === "red" ? 5 : 1)), random).slice(0, spec.candidates);
    for (const sortKey of candidates) markers.push({ color, sortKey, certainty: spec.candidates === spec.included ? "definite" : "possible" });
    for (const sortKey of shuffle(candidates, random).slice(0, spec.included)) deck.push({ color, sortKey, status: "uncut", info: null });
  }
  shuffle(deck, random).forEach((wire, index) => stands[index % stands.length]!.wires.push({ ...wire, id: `w${index + 1}` }));
  stands.forEach(stand => stand.wires.sort((left, right) => left.sortKey - right.sortKey));
  return {
    revision: 0, config, rules: { doubleDetectorYellow: options.rules?.doubleDetectorYellow ?? true },
    players: playerIds.map(id => ({ id, doubleDetectorUsed: false })), captainId, activePlayerId: captainId,
    phase: "initialClues", stands, markers,
    equipment: shuffle(config.equipmentPool, random).slice(0, playerIds.length).map(card => ({ card, state: "locked" })),
    failures: 0, failureLimit: playerIds.length, validations: [], relations: [], history: [], initialCluePlayers: [],
    pending: null, stabilizer: false, turnTouched: false, outcome: null,
  };
}

/** Start a clean attempt; turn order is unchanged and Captain rotates clockwise. */
export function retryGame(previous: GameState, source: number | (() => number), mission = previous.config.mission): GameState {
  const playerIds = previous.players.map(player => player.id);
  const randomness = typeof source === "number" ? { seed: source } : { random: source };
  return createGame({ mission, playerIds, ...randomness, captainId: playerIds[(playerIds.indexOf(previous.captainId) + 1) % playerIds.length], rules: previous.rules });
}
