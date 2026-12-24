import type { GameState, Key, Stand, Wire } from "./types";

export class InvalidCommand extends Error {}
export function requireRule(condition: unknown): asserts condition {
  if (!condition) throw new InvalidCommand();
}
export const matchKey = (wire: Wire): Key | "red" => wire.color === "blue" ? wire.sortKey / 10 : wire.color;
export const allWires = (state: GameState) => state.stands.flatMap(stand => stand.wires);
export const hand = (state: GameState, ownerId: string) => state.stands.filter(stand => stand.ownerId === ownerId).flatMap(stand => stand.wires).filter(wire => wire.status === "uncut");
export function locate(state: GameState, id: string): { stand: Stand; wire: Wire } {
  const stand = state.stands.find(candidate => candidate.wires.some(wire => wire.id === id));
  requireRule(stand);
  return { stand, wire: stand.wires.find(wire => wire.id === id)! };
}
export function record(state: GameState, actorId: string | null, event: string, data: Record<string, unknown> = {}) {
  state.history.push({ sequence: state.history.length + 1, actorId, event, data });
}
export function lose(state: GameState, reason: Exclude<GameState["outcome"], null | "cleared">) {
  state.phase = "lost";
  state.outcome = reason;
  state.pending = null;
  record(state, null, "lost", { reason });
}
export function putClue(state: GameState, actorId: string, wire: Wire, key: Key, negative = false) {
  wire.info = key;
  if (negative) wire.negative = true;
  else delete wire.negative;
  record(state, actorId, "clue", { wireId: wire.id, key, ...(negative ? { negative: true } : {}) });
}
export function shuffle<T>(items: T[], random: () => number): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const draw = random();
    if (!Number.isFinite(draw) || draw < 0 || draw >= 1) throw new Error("Invalid random source");
    const other = Math.floor(draw * (index + 1));
    [result[index], result[other]] = [result[other]!, result[index]!];
  }
  return result;
}
export function cutCounts(state: GameState): Map<Key, number> {
  const counts = new Map<Key, number>();
  for (const wire of allWires(state)) {
    const key = matchKey(wire);
    if (wire.status === "cut" && key !== "red") counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}
