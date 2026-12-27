export type Key = number | "yellow";
export type Color = "blue" | "yellow" | "red";
export type Phase = "initialClues" | "playing" | "won" | "lost";
export interface Wire {
  id: string;
  color: Color;
  sortKey: number;
  status: "uncut" | "cut" | "revealedRed";
  info: Key | null;
  negative?: boolean;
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
  | { kind: "target"; ownWireIds?: string[] }
  | { kind: "clue"; guess: Key }
  | { kind: "actor"; targetId: string }
  | { kind: "exchange"; ownWireId: string }
);
type EquipmentStatus = "locked" | "available" | "used";
export interface EquipmentItem { card: number; state: EquipmentStatus; cover?: number; hidden?: boolean; reusable?: boolean }
export interface RadarAnswer { standId: string; present: boolean }
export interface MissionView {
  number?: number;
  numberKind?: "hazard" | "unlock";
  sequence?: (number | null)[];
  sequenceCuts?: number;
  progress?: number;
  blockedKeys?: Key[];
  role?: { playerId: string; name: string; detail?: string };
  absence?: { playerId: string; value: number }[];
  freeOrder?: boolean;
  redTriple?: boolean;
  revealAction?: "tripleRed" | "revealRed";
  fakeClues?: boolean;
  radar?: { value?: number; answers?: RadarAnswer[]; nominee?: string };
  deadlock?: boolean;
  deadlockLoses?: boolean;
  clearNote?: string;
  timer?: { deadline: number; serverNow: number };
  mayClaim?: boolean;
  canUseEquipment?: boolean;
  blockedEquipment?: number[];
}
export interface MissionState {
  numbers: number[];
  current?: number;
  sequence?: number[];
  previous?: string;
  absence?: { playerId: string; value: number }[];
  radar?: { value?: number; answers?: RadarAnswer[]; nominee?: string; spent: number[] };
}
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
  equipment: EquipmentItem[];
  equipmentDeck: number[];
  missionState: MissionState;
  timer?: { deadline: number; jumpAt?: number };
  failures: number;
  failureLimit: number;
  validations: number[];
  relations: Relation[];
  history: HistoryEntry[];
  initialCluePlayers: string[];
  pending: Pending | null;
  stabilizer: boolean;
  turnTouched: boolean;
  outcome: null | "cleared" | "red" | "skull" | "rookie" | "sequence" | "timeout";
}
export type Command =
  | { type: "clue"; wireId: string }
  | { type: "claimTurn" }
  | { type: "tripleRed"; wireIds: [string, string, string] }
  | { type: "fakeClues"; wireIds: [string, string]; values: [number, number] }
  | { type: "radarDraw" }
  | { type: "nominate"; playerId: string }
  | { type: "dual"; keys: Key[]; targets: string[]; ownWireIds?: string[]; detector?: "double" | "triple" | "super"; ray?: boolean; stabilizer?: boolean }
  | { type: "solo"; key: Key }
  | { type: "revealRed" }
  | { type: "choose"; wireId: string }
  | { type: "equipment"; card: 1 | 12; wireIds: [string, string] }
  | { type: "equipment"; card: 2; wireId: string; teammateId: string }
  | { type: "equipment"; card: 4; wireId: string }
  | { type: "equipment"; card: 6 | 9 | 13 }
  | { type: "equipment"; card: 7; playerIds: string[] }
  | { type: "equipment"; card: 8; value: number }
  | { type: "equipment"; card: 11; playerId: string };
export interface WireView {
  id: string;
  status: Wire["status"];
  info: Key | null;
  face?: { color: Color; sortKey: number };
  negative?: boolean;
  hazard?: boolean;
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
  equipment: { card: number | null; state: EquipmentStatus; cover?: number; reusable?: boolean }[];
  missionRules?: MissionView;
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
