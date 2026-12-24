import type { GameState, GameView } from "./types";

/** Allowlist projection: hidden faces, decision candidates, seed and draw exclusions never cross this boundary. */
export function projectView(state: GameState, seatId: string): GameView | null {
  if (!state.players.some(player => player.id === seatId)) return null;
  const view: GameView = {
    revision: state.revision,
    mission: state.config.mission,
    seatId,
    phase: state.phase,
    players: state.players.map(player => ({ id: player.id, doubleDetectorUsed: player.doubleDetectorUsed })),
    captainId: state.captainId,
    activePlayerId: state.activePlayerId,
    stands: state.stands.map(stand => ({
      id: stand.id,
      ownerId: stand.ownerId,
      wires: stand.wires.map(wire => ({
        id: wire.id, status: wire.status, info: wire.info,
        ...(stand.ownerId === seatId || wire.status !== "uncut" ? { face: { color: wire.color, sortKey: wire.sortKey } } : {}),
      })),
    })),
    markers: state.markers.map(marker => ({ color: marker.color, sortKey: marker.sortKey, certainty: marker.certainty })),
    equipment: state.equipment.map(item => ({ card: item.card, state: item.state })),
    failures: state.failures,
    failureLimit: state.failureLimit,
    validations: [...state.validations],
    relations: state.relations.map(relation => ({ wireIds: [...relation.wireIds], equal: relation.equal })),
    history: structuredClone(state.history),
    pending: state.pending ? {
      ownerId: state.pending.ownerId,
      ...(state.pending.ownerId === seatId ? { options: [...state.pending.options] } : {}),
    } : null,
    stabilizer: state.stabilizer,
    outcome: state.outcome,
  };
  return view;
}
