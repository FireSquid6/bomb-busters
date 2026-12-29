/** One JSON object per line. Never pass cookies, names, room codes or request bodies. */
export function log(level: "info" | "warn" | "error", event: string, fields: Record<string, unknown> = {}) {
  const error = fields.error instanceof Error ? { error: fields.error.message, stack: fields.error.stack } : {};
  console[level](JSON.stringify({ time: new Date().toISOString(), level, event, ...fields, ...error }));
}
