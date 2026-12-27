import type { Command, Key } from "./types";

const text = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 200;
const blue = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 12;
const key = (value: unknown): value is Key => value === "yellow" || blue(value);
const list = (value: unknown, check: (item: unknown) => boolean, min: number, max: number): boolean => Array.isArray(value) && value.length >= min && value.length <= max && Array.from(value).every(check) && new Set(value).size === value.length;

/** Parse an untrusted JSON value, rejecting surplus fields and malformed shapes. */
export function parseCommand(input: unknown): Command | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const data = input as Record<string, unknown>;
  const shape = (required: string[], optional: string[] = []) => required.every(field => Object.hasOwn(data, field)) && Object.keys(data).every(field => [...required, ...optional].includes(field));
  let valid = false;
  switch (data.type) {
    case "clue": case "choose": valid = shape(["type", "wireId"]) && text(data.wireId); break;
    case "revealRed": case "claimTurn": case "radarDraw": valid = shape(["type"]); break;
    case "nominate": valid = shape(["type", "playerId"]) && text(data.playerId); break;
    case "tripleRed": valid = shape(["type", "wireIds"]) && list(data.wireIds, text, 3, 3); break;
    case "fakeClues": valid = shape(["type", "wireIds", "values"]) && list(data.wireIds, text, 2, 2)
      && Array.isArray(data.values) && data.values.length === 2 && Array.from(data.values).every(blue); break;
    case "solo": valid = shape(["type", "key"]) && key(data.key); break;
    case "dual":
      valid = shape(["type", "keys", "targets"], ["ownWireIds", "detector", "ray", "stabilizer"])
        && list(data.keys, key, 1, 2) && list(data.targets, text, 1, 100)
        && (data.ownWireIds === undefined || list(data.ownWireIds, text, (data.keys as Key[]).length, (data.keys as Key[]).length))
        && (data.detector === undefined || ["double", "triple", "super"].includes(data.detector as string))
        && (data.ray === undefined || typeof data.ray === "boolean") && (data.stabilizer === undefined || typeof data.stabilizer === "boolean");
      break;
    case "equipment":
      switch (data.card) {
        case 1: case 12: valid = shape(["type", "card", "wireIds"]) && list(data.wireIds, text, 2, 2); break;
        case 2: valid = shape(["type", "card", "wireId", "teammateId"]) && text(data.wireId) && text(data.teammateId); break;
        case 4: valid = shape(["type", "card", "wireId"]) && text(data.wireId); break;
        case 6: case 9: case 13: valid = shape(["type", "card"]); break;
        case 7: valid = shape(["type", "card", "playerIds"]) && list(data.playerIds, text, 1, 2); break;
        case 8: valid = shape(["type", "card", "value"]) && blue(data.value); break;
        case 11: valid = shape(["type", "card", "playerId"]) && text(data.playerId); break;
      }
  }
  return valid ? structuredClone(input) as Command : null;
}
