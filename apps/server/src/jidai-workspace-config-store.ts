import type { ServerConfig } from "./types.js";
import { createWorkspaceKvStore, isRecord } from "./workspace-kv-store.js";

function normalizeJidaiWorkspaceConfig(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function parseJidaiWorkspaceConfig(configJson: string): Record<string, unknown> {
  try {
    return normalizeJidaiWorkspaceConfig(JSON.parse(configJson));
  } catch {
    return {};
  }
}

const jidaiWorkspaceConfigStore = createWorkspaceKvStore<Record<string, unknown>>({
  tableName: "jidai_workspace_configs",
  valueColumn: "config_json",
  parse: parseJidaiWorkspaceConfig,
  serialize: (value) => JSON.stringify(value),
});

export async function readJidaiWorkspaceConfig(config: ServerConfig, workspaceId: string): Promise<Record<string, unknown>> {
  return await jidaiWorkspaceConfigStore.get(config, workspaceId) ?? {};
}

export async function writeJidaiWorkspaceConfig(
  config: ServerConfig,
  workspaceId: string,
  updater: (current: Record<string, unknown>) => Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const next = normalizeJidaiWorkspaceConfig(updater(await readJidaiWorkspaceConfig(config, workspaceId)));
  await jidaiWorkspaceConfigStore.set(config, workspaceId, next);
  return next;
}

export async function hasJidaiWorkspaceConfig(
  config: ServerConfig,
  workspaceId: string,
): Promise<boolean> {
  return jidaiWorkspaceConfigStore.has(config, workspaceId);
}

export async function seedJidaiWorkspaceConfigIfEmpty(
  config: ServerConfig,
  workspaceId: string,
  seed: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  if (await hasJidaiWorkspaceConfig(config, workspaceId)) {
    return readJidaiWorkspaceConfig(config, workspaceId);
  }
  return writeJidaiWorkspaceConfig(config, workspaceId, () => seed);
}

export function mergeJidaiWorkspaceConfigs(
  legacy: Record<string, unknown>,
  stored: Record<string, unknown>,
): Record<string, unknown> {
  return { ...legacy, ...stored };
}
