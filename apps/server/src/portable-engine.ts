const PORTABLE_ENGINE_TOP_LEVEL_KEYS = [
  "agent",
  "command",
  "instructions",
  "mcp",
  "permission",
  "plugin",
  "share",
  "tools",
  "watcher",
] as const;

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

export function sanitizePortableEngineConfig(engine: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const source = engine && typeof engine === "object" && !Array.isArray(engine) ? engine : {};
  const next: Record<string, unknown> = {};

  for (const key of PORTABLE_ENGINE_TOP_LEVEL_KEYS) {
    if (!(key in source)) continue;
    next[key] = cloneJson(source[key]);
  }

  return next;
}
