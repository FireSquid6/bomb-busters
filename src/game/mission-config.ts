import type { MissionConfig } from "./types";

type WireSpec = number | readonly [included: number, candidates: number];
const values = Array.from({ length: 12 }, (_, i) => i + 1);
function wireSpec(spec: WireSpec, pool: number) {
  const [included, candidates] = typeof spec === "number" ? [spec, spec] : spec;
  return { included, candidates, pool };
}
const config = (blueMax: number, red: WireSpec, yellow: WireSpec, equipmentPool = values, redPool = 11, yellowPool = 11) => ({
  blueMax, red: wireSpec(red, redPool), yellow: wireSpec(yellow, yellowPool), equipmentPool: [...equipmentPool],
});
const field = (red: WireSpec, yellow: WireSpec, omit?: number) => config(12, red, yellow,
  [...values, ...(wireSpec(yellow, 11).included ? [13] : [])].filter(card => card !== omit));

// Public setup quantities, not the shuffled deal or hidden equipment.
const configs: Record<number, (players: number) => Omit<MissionConfig, "mission">> = {
  1: () => config(6, 0, 0, []),
  2: () => config(8, 0, 2, [], 11, 7),
  3: () => config(10, 1, 0, values.slice(0, 10), 9),
  4: n => config(12, 1, n === 2 ? 4 : 2),
  5: n => config(12, n === 2 ? 2 : 1, [2, 3]),
  6: n => config(12, n === 2 ? 2 : 1, 4),
  7: n => config(12, [1, n === 2 ? 3 : 2], 0),
  8: n => config(12, [1, n === 2 ? 3 : 2], n === 2 ? 4 : [2, 3]),
  9: n => n === 2 ? field(2, 4) : field(1, 2),
  10: () => field(1, 4, 11),
  11: n => field(0, n === 2 ? 4 : 2),
  12: n => field(n === 2 ? 2 : 1, 4),
  13: () => field(3, 0),
  14: n => n === 2 ? field(3, 4) : field(2, [2, 3]),
  15: n => field([n === 2 ? 2 : 1, 3], 0),
  16: n => n === 2 ? field(2, 4) : field(1, [2, 3]),
  17: n => field(n === 2 ? 3 : [2, 3], 0),
  18: n => config(12, n === 2 ? 3 : 2, 0, []),
  19: () => field(1, [2, 3]),
};

export function missionConfig(mission: number, playerCount: number): MissionConfig {
  if (!Number.isInteger(playerCount) || playerCount < 2 || playerCount > 5 || !Number.isInteger(mission) || !Object.hasOwn(configs, mission)) throw new Error("Invalid setup");
  return { mission, ...configs[mission]!(playerCount) };
}
