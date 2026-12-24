export type Key = number | "yellow";
export type Color = "blue" | "yellow" | "red";
export type Phase = "initialClues" | "playing" | "won" | "lost";
export interface Wire {
  id: string;
  color: Color;
  sortKey: number;
  status: "uncut" | "cut" | "revealedRed";
  info: Key | null;
}
export interface Stand { id: string; ownerId: string; wires: Wire[] }
export interface Player { id: string; doubleDetectorUsed: boolean }
export interface Marker { color: "yellow" | "red"; sortKey: number; certainty: "possible" | "definite" }
export interface MissionConfig {
  mission: number;
  blueMax: number;
  red: { included: number; candidates: number; pool: number };
  yellow: { included: number; candidates: number; pool: number };
  equipmentPool: number[];
}
export interface RulesOptions { doubleDetectorYellow: boolean }
export interface HistoryEntry { sequence: number; actorId: string | null; event: string; data: Record<string, unknown> }
export interface Relation { wireIds: [string, string]; equal: boolean }
interface Decision {
  ownerId: string;
  options: string[];
  actorId: string;
}
export type Pending = Decision & (
  | { kind: "target" | "clue" }
  | { kind: "actor"; targetId: string }
  | { kind: "exchange"; ownWireId: string }
);
/** Authoritative server-only state. Never serialize this object to a client. */
export interface GameState {
  revision: number;
  config: MissionConfig;
  rules: RulesOptions;
  players: Player[];
  captainId: string;
  activePlayerId: string;
  phase: Phase;
  stands: Stand[];
  markers: Marker[];
  equipment: { card: number; state: "locked" | "available" | "used" }[];
  failures: number;
  failureLimit: number;
  validations: number[];
  relations: Relation[];
  history: HistoryEntry[];
  initialCluePlayers: string[];
  pending: Pending | null;
  stabilizer: boolean;
  turnTouched: boolean;
  outcome: null | "cleared" | "red" | "skull";
}
export type Command =
  | { type: "clue"; wireId: string }
  | { type: "dual"; keys: Key[]; targets: string[]; detector?: "double" | "triple" | "super"; ray?: boolean; stabilizer?: boolean }
  | { type: "solo"; key: Key }
  | { type: "revealRed" }
  | { type: "choose"; wireId: string }
  | { type: "equipment"; card: 1 | 12; wireIds: [string, string] }
  | { type: "equipment"; card: 2; wireId: string; teammateId: string }
  | { type: "equipment"; card: 4; wireId: string }
  | { type: "equipment"; card: 6 | 9 }
  | { type: "equipment"; card: 7; playerIds: string[] }
  | { type: "equipment"; card: 8; value: number }
  | { type: "equipment"; card: 11; playerId: string };
export interface WireView {
  id: string;
  status: Wire["status"];
  info: Key | null;
  face?: { color: Color; sortKey: number };
}
export interface GameView {
  revision: number;
  mission: number;
  seatId: string;
  phase: Phase;
  players: Player[];
  captainId: string;
  activePlayerId: string;
  stands: { id: string; ownerId: string; wires: WireView[] }[];
  markers: Marker[];
  equipment: GameState["equipment"];
  failures: number;
  failureLimit: number;
  validations: number[];
  relations: Relation[];
  history: HistoryEntry[];
  pending: null | { ownerId: string; options?: string[] };
  stabilizer: boolean;
  outcome: GameState["outcome"];
}
export type CommandResult = { ok: true; state: GameState } | { ok: false; error: "invalid-command" };
