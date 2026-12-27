import type { Command, GameView, Key } from "../game/types";
import type { RoomView } from "../server/protocol";

export const cards = [
  ["Label ≠", "label-not-equal", "Select two adjacent own tiles of different categories (at most one cut)."],
  ["Walkie-Talkies", "walkie-talkies", "Select one own uncut tile and a teammate; they privately choose an exchange."],
  ["Triple Detector", "triple-detector", "Dual modifier: select three tiles on one teammate stand; blue declarations only."],
  ["Post-It", "post-it", "Select one own uncut blue tile to publish its number."],
  ["Super Detector", "super-detector", "Dual modifier: select any tile on a teammate stand; targets every uncut tile there. Blue only."],
  ["Rewinder", "rewinder", "Move the failure dial back one."],
  ["Emergency Batteries", "emergency-batteries", "Select one or two players whose Double Detector is used."],
  ["General Radar", "general-radar", "Choose a number; reveal yes/no for each stand."],
  ["Stabilizer", "stabilizer", "Arm at the start of your turn; protects your next Dual Cut."],
  ["X or Y ray", "x-or-y-ray", "Dual modifier: declare two different owned keys."],
  ["Coffee Mug", "coffee-mug", "Choose another nonempty player to take the turn."],
  ["Label =", "label-equal", "Select two adjacent own tiles of equal category (at most one cut)."],
  ["False Bottom", "false-bottom", "Draw up to two equipment cards. No tile or player selection needed."],
] as const;

/** Room revisions order both transports; the observation fence prevents late null replies undoing a socket update. */
export class Snapshots {
  room: RoomView | null = null;
  version = 0;
  private departed = new Set<string>();
  accept(room: RoomView | null, observed = this.version): boolean {
    if (!room) {
      if (observed !== this.version) return false;
    } else {
      if (this.departed.has(room.id)) return false;
      if (this.room?.id === room.id && room.revision <= this.room.revision) return false;
      if (this.room && this.room.id !== room.id && observed !== this.version) return false;
    }
    this.room = room;
    this.version++;
    return true;
  }
  leave(): void {
    if (this.room) this.departed.add(this.room.id);
    this.room = null;
    this.version++;
  }
  enter(room: RoomView): boolean {
    this.departed.delete(room.id);
    return this.accept(room);
  }
}

export interface Draft {
  mode: string;
  key: Key;
  secondKey: Key;
  detector: string;
  ray: boolean;
  stabilizer: boolean;
  card: number;
  players: string[];
  own: string[];
  selected: string[];
  fakeValues: [number, number];
}
export function freshDraft(game?: GameView | null): Draft {
  const allowed = [1,2,3,4,5,6,7,8,9,10,11,12,"yellow" as const].filter(key => !game?.missionRules?.blockedKeys?.includes(key));
  const card = game?.equipment.find(item => item.card !== null && !isCutModifier(item.card) && equipmentReady(game, item.card))?.card ?? 1;
  return { mode: game && hazardHand(game) && game.missionRules?.revealAction === "tripleRed" ? "tripleRed" : "dual", key: game?.missionRules?.radar?.value ?? allowed[0] ?? 1, secondKey: allowed[1] ?? 2, detector: "", ray: false, stabilizer: false, card, players: [], own: [], selected: [], fakeValues: [0, 0] };
}
function requireCount(items: string[], min: number, max = min): void {
  if (items.length < min || items.length > max) throw new Error(`Select ${min === max ? min : `${min}–${max}`} item(s).`);
}
export function buildCommand(game: GameView, draft: Draft): Command {
  const { selected, players, card } = draft;
  if (game.pending) {
    requireCount(selected, 1);
    if (!game.pending.options?.includes(selected[0])) throw new Error("Choose one of your private highlighted tiles.");
    return { type: "choose", wireId: selected[0] };
  }
  if (game.phase === "initialClues") {
    if (game.missionRules?.fakeClues && game.activePlayerId === game.seatId && game.missionRules.role?.playerId === game.seatId) {
      requireCount(selected, 2);
      if (new Set(selected).size !== 2) throw new Error("Select two different tiles.");
      for (const [index, id] of selected.entries()) {
        const stand = game.stands.find(stand => stand.ownerId === game.seatId && stand.wires.some(wire => wire.id === id));
        const wire = stand?.wires.find(wire => wire.id === id);
        const value = draft.fakeValues[index];
        if (!wire?.face || wire.status !== "uncut" || wire.face.color === "red" || !Number.isInteger(value) || value < 1 || value > 12 || wire.face.sortKey === value * 10) throw new Error("Each fake clue must be 1–12 and different from its selected non-red tile.");
      }
      return { type: "fakeClues", wireIds: [selected[0], selected[1]], values: draft.fakeValues };
    }
    requireCount(selected, 1); return { type: "clue", wireId: selected[0] };
  }
  if (draft.mode === "claimTurn") return { type: "claimTurn" };
  if (draft.mode === "radarDraw") return { type: "radarDraw" };
  if (draft.mode === "nominate") { requireCount(players, 1); return { type: "nominate", playerId: players[0] }; }
  if (draft.mode === "tripleRed") {
    requireCount(selected, 3);
    if (new Set(selected).size !== 3) throw new Error("Select three different tiles.");
    return { type: "tripleRed", wireIds: [selected[0], selected[1], selected[2]] };
  }
  if (draft.mode === "revealRed") return { type: "revealRed" };
  const key = game.missionRules?.radar?.value ?? draft.key;
  if (draft.mode === "solo") return { type: "solo", key };
  if (draft.mode === "dual") {
    let targets = selected;
    if (draft.detector === "super") {
      requireCount(selected, 1);
      const stand = game.stands.find(stand => stand.wires.some(wire => wire.id === selected[0]));
      targets = stand?.wires.filter(wire => wire.status === "uncut").map(wire => wire.id) ?? [];
    } else requireCount(targets, draft.detector === "double" ? 2 : draft.detector === "triple" ? 3 : 1);
    return { type: "dual", keys: draft.ray ? [key, draft.secondKey] : [key], targets, ...(draft.own.length ? { ownWireIds: draft.own } : {}),
      ...(draft.detector ? { detector: draft.detector as "double" | "triple" | "super" } : {}),
      ...(draft.ray ? { ray: true } : {}), ...(draft.stabilizer ? { stabilizer: true } : {}) };
  }
  switch (card) {
    case 1: case 12: requireCount(selected, 2); return { type: "equipment", card, wireIds: [selected[0], selected[1]] };
    case 2: requireCount(selected, 1); requireCount(players, 1); return { type: "equipment", card, wireId: selected[0], teammateId: players[0] };
    case 4: requireCount(selected, 1); return { type: "equipment", card, wireId: selected[0] };
    case 6: case 9: case 13: return { type: "equipment", card };
    case 7: requireCount(players, 1, 2); return { type: "equipment", card, playerIds: players };
    case 8: if (draft.key === "yellow") throw new Error("Radar needs a blue number."); return { type: "equipment", card, value: draft.key };
    case 11: requireCount(players, 1); return { type: "equipment", card, playerId: players[0] };
    default: throw new Error("Use this card as a Dual Cut modifier.");
  }
}
export function selectable(game: GameView, wireId: string, draft: Draft): boolean {
  const stand = game.stands.find(stand => stand.wires.some(wire => wire.id === wireId));
  const wire = stand?.wires.find(wire => wire.id === wireId);
  if (!wire || !stand) return false;
  if (game.pending) return !!game.pending.options?.includes(wireId);
  if (game.phase === "won" || game.phase === "lost") return false;
  const own = stand.ownerId === game.seatId;
  if (game.phase === "initialClues") return game.activePlayerId === game.seatId && own && wire.status === "uncut" && wire.face?.color === "blue"
    && (!initialFakeClues(game) || draft.selected.length < 2 || draft.selected.includes(wireId));
  const actor = game.missionRules?.radar?.nominee ?? game.activePlayerId;
  if (draft.mode === "tripleRed" || (hazardHand(game) && game.missionRules?.revealAction === "tripleRed")) return actor === game.seatId && game.missionRules?.revealAction === "tripleRed" && game.missionRules.redTriple !== false && wire.status === "uncut" && (draft.selected.length < 3 || draft.selected.includes(wireId));
  if (directCut(game, draft)) {
    if (wire.status !== "uncut") return false;
    if (hazardHand(game)) return own;
    if (!own) {
      const chosen = draft.selected[0];
      return draft.own.length === (draft.ray ? 2 : 1) && (!chosen || stand.wires.some(w => w.id === chosen))
        && stand.wires.filter(w => w.status === "uncut").length >= targetCount(draft);
    }
    const key = wireKey(wire);
    if (key === undefined || (game.missionRules?.radar?.value !== undefined && key !== game.missionRules.radar.value)) return false;
    if (game.missionRules?.blockedKeys?.includes(key) && !(game.missionRules.deadlock && game.missionRules.deadlockLoses)) return false;
    if (key === "yellow" && (draft.detector === "triple" || draft.detector === "super")) return false;
    if (draft.own.includes(wireId) || !draft.own.length) return true;
    if (draft.ray) return draft.own.length < 2 && key !== draft.key;
    return !draft.detector && !draft.stabilizer && !game.stabilizer && !draft.selected.length && key === draft.key;
  }
  if (draft.mode !== "equipment" || !equipmentReady(game, draft.card)) return false;
  if (draft.card === 1 || draft.card === 12) return own;
  return own && wire.status === "uncut" && (draft.card === 2 || (draft.card === 4 && wire.face?.color === "blue"));
}
export function hazardHand(game: GameView): boolean {
  if (game.phase !== "playing" || game.activePlayerId !== game.seatId || game.pending) return false;
  const own = game.stands.filter(stand => stand.ownerId === game.seatId).flatMap(stand => stand.wires).filter(wire => wire.status === "uncut");
  return own.length > 0 && own.every(wire => wire.face?.color === "red" || wire.hazard === true);
}
export function directCut(game: GameView, draft: Draft): boolean {
  if (game.phase !== "playing" || game.pending) return false;
  if (hazardHand(game)) return game.missionRules?.revealAction !== "tripleRed";
  const radar = game.missionRules?.radar;
  return draft.mode === "dual" && (!radar || !!radar.nominee) && cutterId(game) === game.seatId;
}
export const cutModifiers = { 3: "triple", 5: "super", 9: "stabilizer", 10: "ray" } as const;
export function isCutModifier(card: number): card is keyof typeof cutModifiers { return Object.hasOwn(cutModifiers, card); }
export function equipmentReady(game: GameView, card: number): boolean {
  return game.phase === "playing" && !game.pending && !hazardHand(game) && game.missionRules?.canUseEquipment !== false
    && !game.missionRules?.blockedEquipment?.includes(card) && game.equipment.some(item => item.card === card && item.state === "available" && !item.reusable);
}
const targetCount = (draft: Draft) => draft.detector === "triple" ? 3 : draft.detector === "double" ? 2 : 1;
const wireKey = (wire: GameView["stands"][number]["wires"][number]): Key | undefined => !wire.face || wire.hazard || wire.face.color === "red"
  ? undefined : wire.face.color === "yellow" ? "yellow" : wire.face.sortKey / 10;
export function cutPrompt(game: GameView, draft: Draft): string {
  if (hazardHand(game)) return "Select a hazard in your hand to reveal it all.";
  if (!draft.own.length) {
    const scan = game.missionRules?.radar?.value;
    return scan !== undefined ? `Select a ${scan} from your hand.` : draft.ray ? "X or Y: select the first of two wires from your hand." : "Select a wire from your hand.";
  }
  if (draft.ray && draft.own.length < 2) return "X or Y: select a different value from your hand.";
  if (draft.detector === "super") return "Select one teammate wire to target its entire stand.";
  if (targetCount(draft) > 1) return `Select ${targetCount(draft) - draft.selected.length} more wires on one teammate stand.`;
  return draft.ray || draft.stabilizer || game.stabilizer ? "Select a wire on a teammate’s stand." : "Select a teammate wire for a Dual Cut, or another matching wire of your own for a Solo Cut.";
}
export function toggleCutModifier(draft: Draft, modifier: "double" | "triple" | "super" | "ray" | "stabilizer"): Draft {
  return { ...draft, mode: "dual", own: [], selected: [], ...(modifier === "ray" || modifier === "stabilizer"
    ? { [modifier]: !draft[modifier] } : { detector: draft.detector === modifier ? "" : modifier }) };
}
export function pickWire(game: GameView, draft: Draft, id: string): { draft: Draft; command?: Command } {
  const direct = directCut(game, draft);
  if (!selectable(game, id, draft)) throw new Error(direct ? cutPrompt(game, draft) : "That wire cannot be selected right now.");
  if (!direct) {
    const selected = draft.selected.includes(id) ? draft.selected.filter(wire => wire !== id) : [...draft.selected, id];
    const fakeValues: Draft["fakeValues"] = initialFakeClues(game)
      ? [draft.fakeValues[draft.selected.indexOf(selected[0])] ?? 0, draft.fakeValues[draft.selected.indexOf(selected[1])] ?? 0] : draft.fakeValues;
    return { draft: { ...draft, selected, fakeValues } };
  }
  if (hazardHand(game)) return { draft, command: { type: "revealRed" } };
  const stand = game.stands.find(item => item.wires.some(wire => wire.id === id))!;
  if (stand.ownerId === game.seatId) {
    const key = wireKey(stand.wires.find(wire => wire.id === id)!)!;
    if (draft.own.includes(id)) return { draft: { ...draft, own: [], selected: [] } };
    if (!draft.own.length) return { draft: { ...draft, own: [id], key } };
    if (draft.ray) return { draft: { ...draft, own: [...draft.own, id], secondKey: key } };
    return { draft, command: { type: "solo", key } };
  }
  const selected = draft.selected.includes(id) ? draft.selected.filter(wire => wire !== id) : [...draft.selected, id];
  const next = { ...draft, selected };
  return { draft: next, ...(selected.length === targetCount(draft) ? { command: buildCommand(game, next) } : {}) };
}
export function cutterId(game: GameView): string {
  return game.missionRules?.radar?.nominee ?? game.activePlayerId;
}
export function initialFakeClues(game: GameView): boolean {
  return game.phase === "initialClues" && !!game.missionRules?.fakeClues && game.missionRules.role?.playerId === game.seatId && game.activePlayerId === game.seatId;
}
export function remainingTime(timer: { deadline: number; serverNow: number }, elapsed = 0): string {
  const seconds = Math.max(0, Math.ceil((timer.deadline - timer.serverNow - Math.max(0, elapsed)) / 1000));
  return `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}
export function escape(value: unknown): string {
  return String(value).replace(/[&<>"']/g, symbol => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[symbol]!);
}
