import { hand, locate, matchKey } from "./rules-core";
import type { Command, GameState, Key, Stand } from "./types";

export type EquipmentCommand = Extract<Command, { type: "equipment" }>;
type DualCommand = Extract<Command, { type: "dual" }>;

/** Bound engine operations keep validation failures and mission policy in the transaction. */
export interface EquipmentContext {
  state: GameState;
  actorId: string;
  requireRule(condition: unknown): asserts condition;
  useCard(card: number): void;
  record(event: string, data?: Record<string, unknown>): void;
  clue(wireId: string): void;
  nextTurn(chosenId?: string): void;
  drawEquipment(count: number): void;
}

export interface EquipmentCard {
  unlockKey: Key;
  activate?(ctx: EquipmentContext, command: EquipmentCommand): void;
  applyDual?(ctx: EquipmentContext, command: DualCommand, targetStand: Stand): void;
}

export function radarAnswers(state: GameState, value: number) {
  return state.stands.map(stand => ({
    standId: stand.id,
    present: stand.wires.some(wire => wire.status === "uncut" && matchKey(wire) === value),
  }));
}

function standalone<N extends EquipmentCommand["card"]>(
  card: N,
  effect: (ctx: EquipmentContext, command: EquipmentCommand & { card: N }) => void,
): EquipmentCard {
  return {
    unlockKey: card === 13 ? "yellow" : card,
    activate(ctx: EquipmentContext, command) {
      ctx.requireRule(command.card === card);
      ctx.useCard(card);
      effect(ctx, command as EquipmentCommand & { card: N });
      if (ctx.state.activePlayerId === ctx.actorId) ctx.state.turnTouched = true;
    },
  };
}

function label(card: 1 | 12): EquipmentCard {
  return standalone(card, (ctx: EquipmentContext, command) => {
    const [first, second] = command.wireIds.map(id => locate(ctx.state, id));
    ctx.requireRule(first && second);
    ctx.requireRule(first.stand.ownerId === ctx.actorId && first.stand.id === second.stand.id);
    ctx.requireRule(Math.abs(first.stand.wires.indexOf(first.wire) - first.stand.wires.indexOf(second.wire)) === 1);
    ctx.requireRule(first.wire.status === "uncut" || second.wire.status === "uncut");
    const equal = card === 12;
    ctx.requireRule((matchKey(first.wire) === matchKey(second.wire)) === equal);
    ctx.state.relations.push({ wireIds: command.wireIds, equal });
    ctx.record("relation", { wireIds: command.wireIds, equal });
  });
}

function armStabilizer(ctx: EquipmentContext) {
  ctx.requireRule(ctx.state.activePlayerId === ctx.actorId && !ctx.state.turnTouched && !ctx.state.stabilizer);
  ctx.state.stabilizer = true;
}

export const equipmentCards: Record<number, EquipmentCard> = {
  1: label(1),
  2: standalone(2, (ctx: EquipmentContext, command) => {
    const options = hand(ctx.state, command.teammateId).map(wire => wire.id);
    ctx.requireRule(command.teammateId !== ctx.actorId && options.length);
    ctx.requireRule(hand(ctx.state, ctx.actorId).some(wire => wire.id === command.wireId));
    ctx.state.pending = { kind: "exchange", ownerId: command.teammateId, actorId: ctx.actorId, ownWireId: command.wireId, options };
    // The initiating selection stays private until both selections are committed.
    ctx.record("exchangeRequested", { teammateId: command.teammateId });
  }),
  3: {
    unlockKey: 3,
    applyDual(ctx: EquipmentContext, command) {
      ctx.requireRule(command.detector === "triple" && !command.keys.includes("yellow") && command.targets.length === 3);
      ctx.useCard(3);
    },
  },
  4: standalone(4, (ctx: EquipmentContext, command) => {
    ctx.requireRule(hand(ctx.state, ctx.actorId).find(wire => wire.id === command.wireId)?.color === "blue");
    ctx.clue(command.wireId);
  }),
  5: {
    unlockKey: 5,
    applyDual(ctx: EquipmentContext, command, targetStand) {
      ctx.requireRule(command.detector === "super" && !command.keys.includes("yellow"));
      ctx.requireRule(command.targets.length === targetStand.wires.filter(wire => wire.status === "uncut").length);
      ctx.useCard(5);
    },
  },
  6: standalone(6, ctx => {
    ctx.state.failures = Math.max(0, ctx.state.failures - 1);
    ctx.record("rewind", { failures: ctx.state.failures });
  }),
  7: standalone(7, (ctx: EquipmentContext, command) => {
    for (const id of command.playerIds) {
      const player = ctx.state.players.find(item => item.id === id);
      ctx.requireRule(player?.doubleDetectorUsed);
      player.doubleDetectorUsed = false;
    }
    ctx.record("batteries", { playerIds: command.playerIds });
  }),
  8: standalone(8, (ctx, command) => {
    ctx.record("radar", { value: command.value, answers: radarAnswers(ctx.state, command.value) });
  }),
  9: {
    ...standalone(9, ctx => {
      armStabilizer(ctx);
      ctx.record("stabilizer");
    }),
    applyDual(ctx: EquipmentContext, command) {
      ctx.requireRule(command.stabilizer);
      armStabilizer(ctx);
      ctx.useCard(9);
    },
  },
  10: {
    unlockKey: 10,
    applyDual(ctx: EquipmentContext, command) {
      ctx.requireRule(command.ray && command.keys.length === 2);
      ctx.useCard(10);
    },
  },
  11: standalone(11, (ctx: EquipmentContext, command) => {
    ctx.requireRule(ctx.state.activePlayerId === ctx.actorId && !ctx.state.stabilizer);
    ctx.requireRule(command.playerId !== ctx.actorId && hand(ctx.state, command.playerId).length);
    ctx.record("coffee", { playerId: command.playerId });
    ctx.nextTurn(command.playerId);
  }),
  12: label(12),
  13: standalone(13, ctx => { ctx.drawEquipment(2); }),
};
