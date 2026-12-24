import { isHazard, missionRules } from "./missions";
import { cutCounts } from "./rules-core";
import type { GameState, GameView } from "./types";

/** Allowlist projection: hidden faces, decision candidates, seed and draw exclusions never cross this boundary. */
export function projectView(state: GameState, seatId: string, now = Date.now()): GameView | null {
  if (!state.players.some(player => player.id === seatId)) return null;
  const mission = missionRules(state.config.mission);
  const missionView = mission.view?.(state, seatId, cutCounts(state));
  const visibleEquipment = state.equipment.filter(item => !item.hidden);
  const blockedEquipment = mission.allowEquipment ? visibleEquipment.filter(item => !mission.allowEquipment!(state, seatId, item.card)).map(item => item.card) : undefined;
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
        ...(wire.negative ? { negative: true } : {}),
        ...(stand.ownerId === seatId || wire.status !== "uncut" ? {
          face: { color: wire.color, sortKey: wire.sortKey },
          ...(wire.color !== "red" && isHazard(state, wire) ? { hazard: true } : {}),
        } : {}),
      })),
    })),
    markers: state.markers.map(marker => ({ color: marker.color, sortKey: marker.sortKey, certainty: marker.certainty })),
    equipment: state.equipment.map(item => ({
      card: item.hidden ? null : item.card, state: item.state,
      ...(item.cover === undefined ? {} : { cover: item.cover }),
      ...(item.reusable ? { reusable: true } : {}),
    })),
    ...(missionView || state.timer || mission.allowEquipment ? { missionRules: {
      ...structuredClone(missionView),
      ...(state.timer && state.phase === "playing" ? { timer: { deadline: state.timer.deadline, serverNow: now } } : {}),
      ...(blockedEquipment ? { blockedEquipment, canUseEquipment: visibleEquipment.length > blockedEquipment.length } : {}),
    } } : {}),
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
