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
  selected: string[];
}
export function freshDraft(): Draft {
  return { mode: "dual", key: 1, secondKey: 2, detector: "", ray: false, stabilizer: false, card: 1, players: [], selected: [] };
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
  if (game.phase === "initialClues") { requireCount(selected, 1); return { type: "clue", wireId: selected[0] }; }
  if (draft.mode === "revealRed") return { type: "revealRed" };
  if (draft.mode === "solo") return { type: "solo", key: draft.key };
  if (draft.mode === "dual") {
    let targets = selected;
    if (draft.detector === "super") {
      requireCount(selected, 1);
      const stand = game.stands.find(stand => stand.wires.some(wire => wire.id === selected[0]));
      targets = stand?.wires.filter(wire => wire.status === "uncut").map(wire => wire.id) ?? [];
    } else requireCount(targets, draft.detector === "double" ? 2 : draft.detector === "triple" ? 3 : 1);
    return { type: "dual", keys: draft.ray ? [draft.key, draft.secondKey] : [draft.key], targets,
      ...(draft.detector ? { detector: draft.detector as "double" | "triple" | "super" } : {}),
      ...(draft.ray ? { ray: true } : {}), ...(draft.stabilizer ? { stabilizer: true } : {}) };
  }
  switch (card) {
    case 1: case 12: requireCount(selected, 2); return { type: "equipment", card, wireIds: [selected[0], selected[1]] };
    case 2: requireCount(selected, 1); requireCount(players, 1); return { type: "equipment", card, wireId: selected[0], teammateId: players[0] };
    case 4: requireCount(selected, 1); return { type: "equipment", card, wireId: selected[0] };
    case 6: case 9: return { type: "equipment", card };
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
  if (game.phase === "initialClues") return game.activePlayerId === game.seatId && own && wire.status === "uncut" && wire.face?.color === "blue";
  if (draft.mode === "dual") return game.activePlayerId === game.seatId && !own && wire.status === "uncut";
  if (draft.mode !== "equipment") return false;
  if (draft.card === 1 || draft.card === 12) return own;
  return own && wire.status === "uncut" && (draft.card === 2 || (draft.card === 4 && wire.face?.color === "blue"));
}
export function escape(value: unknown): string {
  return String(value).replace(/[&<>"']/g, symbol => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[symbol]!);
}
