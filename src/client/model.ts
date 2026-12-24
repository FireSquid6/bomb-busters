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
  selected: string[];
  fakeValues: [number, number];
}
export function freshDraft(game?: GameView | null): Draft {
  const allowed = [1,2,3,4,5,6,7,8,9,10,11,12,"yellow" as const].filter(key => !game?.missionRules?.blockedKeys?.includes(key));
  const card = game?.equipment.find(item => item.card !== null && ![3,5,10].includes(item.card) && !item.reusable && !game?.missionRules?.blockedEquipment?.includes(item.card) && item.state === "available")?.card ?? 1;
  return { mode: game && cutterId(game) !== game.seatId && game.missionRules?.canUseEquipment !== false ? "equipment" : "dual", key: game?.missionRules?.radar?.value ?? allowed[0] ?? 1, secondKey: allowed[1] ?? 2, detector: "", ray: false, stabilizer: false, card, players: [], selected: [], fakeValues: [1, 2] };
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
    return { type: "dual", keys: draft.ray ? [key, draft.secondKey] : [key], targets,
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
  if (game.phase === "initialClues") return game.activePlayerId === game.seatId && own && wire.status === "uncut" && (game.missionRules?.fakeClues && game.missionRules.role?.playerId === game.seatId ? !!wire.face && wire.face.color !== "red" : wire.face?.color === "blue");
  const actor = game.missionRules?.radar?.nominee ?? game.activePlayerId;
  if (draft.mode === "tripleRed") return actor === game.seatId && game.missionRules?.revealAction === "tripleRed" && game.missionRules.redTriple !== false && wire.status === "uncut";
  if (draft.mode === "dual") return actor === game.seatId && !own && wire.status === "uncut";
  if (draft.mode !== "equipment" || game.missionRules?.canUseEquipment === false || game.missionRules?.blockedEquipment?.includes(draft.card)) return false;
  if (draft.card === 1 || draft.card === 12) return own;
  return own && wire.status === "uncut" && (draft.card === 2 || (draft.card === 4 && wire.face?.color === "blue"));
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
