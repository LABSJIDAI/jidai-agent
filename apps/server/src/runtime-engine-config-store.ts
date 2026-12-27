import { desktopConfigSchema, type DesktopConfig } from "@jidai/types/den/desktop-policies-runtime";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { importNodeSqlite, runtimeDbPath } from "./runtime-db.js";
import type { ServerConfig } from "./types.js";
import {
  createWorkspaceKvStore,
  isRecord,
  SAFE_UPDATED_AT_SQL,
  UNSAFE_UPDATED_AT_RAW_SQL,
  warnUnsafeUpdatedAt,
} from "./workspace-kv-store.js";

export { runtimeDbPath, runtimeStorageDir } from "./runtime-db.js";

export type RuntimeEngineConfig = {
  managedPolicy?: DesktopConfig;
  managedPrompt?: string;
  default_agent?: string;
  plugin?: string[];
  disabled_providers?: string[];
  mcp?: Record<string, Record<string, unknown>>;
  permission?: {
    external_directory?: Record<string, unknown>;
  };
  provider?: Record<string, unknown>;
};

export const ENGINE_GLOBAL_RUNTIME_CONFIG_ID = "__jidai_engine_global__";

const JIDAI_CLOUD_MCP_RESERVED_NAME = "jidai-cloud";

export function isEngineGlobalRuntimeConfigId(workspaceId: string): boolean {
  return workspaceId === ENGINE_GLOBAL_RUNTIME_CONFIG_ID;
}

function normalizeRuntimeEngineConfig(value: unknown): RuntimeEngineConfig {
  if (!isRecord(value)) return {};
  const defaultAgent = typeof value.default_agent === "string" ? value.default_agent : undefined;
  const plugin = Array.isArray(value.plugin) ? value.plugin.filter((item) => typeof item === "string") : undefined;
  const disabledProviders = Array.isArray(value.disabled_providers)
    ? value.disabled_providers.filter((item) => typeof item === "string")
    : undefined;
  const mcp = isRecord(value.mcp) ? value.mcp as Record<string, Record<string, unknown>> : undefined;
  const permission = isRecord(value.permission) ? value.permission : undefined;
  const externalDirectory = permission && isRecord(permission.external_directory) ? permission.external_directory : undefined;
  const provider = isRecord(value.provider) ? value.provider : undefined;
  const managedPrompt = typeof value.managedPrompt === "string" && value.managedPrompt.trim() ? value.managedPrompt : undefined;
  return {
    ...(defaultAgent ? { default_agent: defaultAgent } : {}),
    ...(value.managedPolicy !== undefined ? { managedPolicy: desktopConfigSchema.parse(value.managedPolicy) } : {}),
    ...(managedPrompt ? { managedPrompt } : {}),
    ...(plugin ? { plugin } : {}),
    ...(disabledProviders ? { disabled_providers: disabledProviders } : {}),
    ...(mcp ? { mcp } : {}),
    ...(externalDirectory ? { permission: { external_directory: externalDirectory } } : {}),
    ...(provider ? { provider } : {}),
  };
}

function parseRuntimeEngineConfig(configJson: string): RuntimeEngineConfig {
  try {
    return normalizeRuntimeEngineConfig(JSON.parse(configJson));
  } catch {
    return {};
  }
}

const runtimeEngineConfigStore = createWorkspaceKvStore<RuntimeEngineConfig>({
  tableName: "runtime_engine_configs",
  valueColumn: "config_json",
  parse: parseRuntimeEngineConfig,
  serialize: (value) => JSON.stringify(value),
});

export type RuntimeEngineConfigWriteListener = (config: ServerConfig, workspaceId: string, snapshot: RuntimeEngineConfig) => void;

const writeListeners = new Set<RuntimeEngineConfigWriteListener>();

export function onRuntimeEngineConfigWrite(listener: RuntimeEngineConfigWriteListener): () => void {
  writeListeners.add(listener);
  return () => writeListeners.delete(listener);
}

export function runtimePluginList(config: RuntimeEngineConfig): string[] {
  return Array.isArray(config.plugin) ? config.plugin.filter((item) => typeof item === "string") : [];
}

export function runtimeDisabledProviderList(config: RuntimeEngineConfig): string[] {
  return Array.isArray(config.disabled_providers)
    ? config.disabled_providers.filter((item) => typeof item === "string")
    : [];
}

export function runtimeMcpMap(config: RuntimeEngineConfig): Record<string, Record<string, unknown>> {
  return isRecord(config.mcp) ? config.mcp as Record<string, Record<string, unknown>> : {};
}

export function runtimeProviderMap(config: RuntimeEngineConfig): Record<string, Record<string, unknown>> {
  const provider: Record<string, Record<string, unknown>> = {};
  if (!isRecord(config.provider)) return provider;
  for (const [providerId, value] of Object.entries(config.provider)) {
    if (isRecord(value)) provider[providerId] = value;
  }
  return provider;
}

export async function readRuntimeMcpConfig(
  config: ServerConfig,
  workspaceId: string,
  name: string,
): Promise<Record<string, unknown> | null> {
  return runtimeMcpMap(await readRuntimeEngineConfig(config, workspaceId))[name] ?? null;
}

export async function readGlobalRuntimeMcpConfig(
  config: ServerConfig,
  name: string,
): Promise<Record<string, unknown> | null> {
  return await readRuntimeMcpConfig(config, ENGINE_GLOBAL_RUNTIME_CONFIG_ID, name);
}

export function runtimeExternalDirectory(config: RuntimeEngineConfig): Record<string, unknown> {
  const permission = isRecord(config.permission) ? config.permission : null;
  const externalDirectory = permission && isRecord(permission.external_directory) ? permission.external_directory : null;
  return externalDirectory ?? {};
}

export function mergeRuntimeProviderUpdate(
  current: unknown,
  update: Record<string, unknown>,
  mergeModelsFor: ReadonlySet<string> = new Set(),
): Record<string, unknown> | undefined {
  const next: Record<string, unknown> = { ...(isRecord(current) ? current : {}) };
  for (const [providerId, value] of Object.entries(update)) {
    if (value === null) {
      delete next[providerId];
    } else if (isRecord(value)) {
      const existing = next[providerId];
      next[providerId] = mergeModelsFor.has(providerId) && isRecord(existing) && isRecord(existing.models)
        ? { ...value, models: { ...existing.models, ...(isRecord(value.models) ? value.models : {}) } }
        : value;
    }
  }
  return Object.keys(next).length ? next : undefined;
}

export async function readRuntimeEngineConfig(config: ServerConfig, workspaceId: string): Promise<RuntimeEngineConfig> {
  return await runtimeEngineConfigStore.get(config, workspaceId) ?? {};
}

const runtimeMcpRevisions = new WeakMap<ServerConfig, Map<string, Map<string, number>>>();

export function readRuntimeMcpConfigRevisions(config: ServerConfig, workspaceId: string, name: string): Array<number | null> {
  const revisions = runtimeMcpRevisions.get(config);
  return [ENGINE_GLOBAL_RUNTIME_CONFIG_ID, workspaceId].map(id => revisions?.get(id)?.get(name) ?? null);
}

export async function readGlobalRuntimeEngineConfig(config: ServerConfig): Promise<RuntimeEngineConfig> {
  return await readRuntimeEngineConfig(config, ENGINE_GLOBAL_RUNTIME_CONFIG_ID);
}

export type RuntimeEngineConfigRow = {
  workspaceId: string;
  value: RuntimeEngineConfig;
  updatedAt: number;
};

function runtimeEngineConfigRow(value: unknown): RuntimeEngineConfigRow | null {
  if (
    !isRecord(value)
    || typeof value.workspaceId !== "string"
    || typeof value.configJson !== "string"
    || typeof value.updatedAt !== "number"
  ) return null;
  return {
    workspaceId: value.workspaceId,
    value: parseRuntimeEngineConfig(value.configJson),
    updatedAt: value.updatedAt,
  };
}

const SQLITE_READONLY_RECOVERY = 264;
const SQLITE_READONLY_ROLLBACK = 776;

function needsWritableSqliteRecovery(error: unknown): boolean {
  if (!isRecord(error)) return false;
  if (error.code === "ERR_SQLITE_ERROR") {
    return error.errcode === SQLITE_READONLY_RECOVERY || error.errcode === SQLITE_READONLY_ROLLBACK;
  }
  return error.code === "SQLITE_READONLY_RECOVERY" || error.code === "SQLITE_READONLY_ROLLBACK";
}

function existingWritableSqliteUri(path: string): string {
  const url = pathToFileURL(path);
  const uncPath = url.hostname ? `//${url.hostname}` : "";
  return `file://${uncPath}${url.pathname}?mode=rw`;
}

async function queryRuntimeEngineConfigRows(path: string, sql: string, readOnly: boolean): Promise<unknown[]> {
  if (typeof process.versions.bun === "string") {
    const { Database } = await import("bun:sqlite");
    const sqlite = new Database(path, readOnly ? { readonly: true, create: false } : { readwrite: true, create: false });
    try {
      return sqlite.query(sql).all();
    } finally {
      sqlite.close();
    }
  }
  const { DatabaseSync } = await importNodeSqlite();
  const sqlite = new DatabaseSync(readOnly ? path : existingWritableSqliteUri(path), { readOnly });
  try {
    return sqlite.prepare(sql).all();
  } finally {
    sqlite.close();
  }
}

export async function listRuntimeEngineConfigRows(config: ServerConfig): Promise<RuntimeEngineConfigRow[]> {
  const path = runtimeDbPath(config);
  if (!existsSync(path)) return [];
  const sql = `
    SELECT
      workspace_id AS workspaceId,
      config_json AS configJson,
      ${SAFE_UPDATED_AT_SQL} AS updatedAt,
      ${UNSAFE_UPDATED_AT_RAW_SQL} AS unsafeUpdatedAt
    FROM runtime_engine_configs
  `;
  let rows: unknown[];
  try {
    try {
      rows = await queryRuntimeEngineConfigRows(path, sql, true);
    } catch (error) {
      if (config.readOnly || !needsWritableSqliteRecovery(error)) throw error;
      rows = await queryRuntimeEngineConfigRows(path, sql, false);
    }
  } catch (error) {
    if (classifyReadonlySqliteFailure(error) === "table-missing") return [];
    throw error;
  }
  return rows.flatMap((row) => {
    if (isRecord(row)) {
      warnUnsafeUpdatedAt(
        "runtime_engine_configs",
        typeof row.workspaceId === "string" ? row.workspaceId : undefined,
        row.unsafeUpdatedAt,
      );
    }
    const parsed = runtimeEngineConfigRow(row);
    return parsed ? [parsed] : [];
  });
}

export type EditableRuntimeEngineConfig = Omit<RuntimeEngineConfig, "managedPolicy" | "managedPrompt">;

export async function writeGlobalRuntimeEngineConfig(
  config: ServerConfig,
  updater: (current: EditableRuntimeEngineConfig) => EditableRuntimeEngineConfig,
): Promise<{ config: RuntimeEngineConfig; changed: boolean }> {
  return await writeRuntimeEngineConfig(config, ENGINE_GLOBAL_RUNTIME_CONFIG_ID, updater);
}

function uniqueStrings(items: string[]): string[] {
  return items.filter((item, index, list) => list.indexOf(item) === index);
}

export function mergeRuntimeEngineConfigLayers(
  base: RuntimeEngineConfig,
  overlay: RuntimeEngineConfig,
): RuntimeEngineConfig {
  const plugin = uniqueStrings([
    ...runtimePluginList(base),
    ...runtimePluginList(overlay),
  ]);
  const disabledProviders = uniqueStrings([
    ...runtimeDisabledProviderList(base),
    ...runtimeDisabledProviderList(overlay),
  ]);
  const mcp = {
    ...runtimeMcpMap(base),
    ...runtimeMcpMap(overlay),
  };
  const globalCloudMcp = runtimeMcpMap(base)[JIDAI_CLOUD_MCP_RESERVED_NAME];
  if (globalCloudMcp) mcp[JIDAI_CLOUD_MCP_RESERVED_NAME] = globalCloudMcp;
  const basePermission = isRecord(base.permission) ? base.permission : {};
  const overlayPermission = isRecord(overlay.permission) ? overlay.permission : {};
  const externalDirectory = {
    ...runtimeExternalDirectory(base),
    ...runtimeExternalDirectory(overlay),
  };
  const permission = {
    ...basePermission,
    ...overlayPermission,
    ...(Object.keys(externalDirectory).length ? { external_directory: externalDirectory } : {}),
  };
  const provider = {
    ...runtimeProviderMap(base),
    ...runtimeProviderMap(overlay),
  };

  return normalizeRuntimeEngineConfig({
    ...(base.managedPolicy ? { managedPolicy: base.managedPolicy } : {}),
    ...(base.managedPrompt ? { managedPrompt: base.managedPrompt } : {}),
    ...(base.default_agent || overlay.default_agent ? { default_agent: overlay.default_agent ?? base.default_agent } : {}),
    ...(plugin.length ? { plugin } : {}),
    ...(disabledProviders.length ? { disabled_providers: disabledProviders } : {}),
    ...(Object.keys(mcp).length ? { mcp } : {}),
    ...(Object.keys(permission).length ? { permission } : {}),
    ...(Object.keys(provider).length ? { provider } : {}),
  });
}

export async function readEffectiveRuntimeEngineConfig(
  config: ServerConfig,
  workspaceId: string,
): Promise<RuntimeEngineConfig> {
  if (isEngineGlobalRuntimeConfigId(workspaceId)) {
    return await readRuntimeEngineConfig(config, workspaceId);
  }
  const [globalRuntime, workspaceRuntime] = await Promise.all([
    readGlobalRuntimeEngineConfig(config),
    readRuntimeEngineConfig(config, workspaceId),
  ]);
  return mergeRuntimeEngineConfigLayers(globalRuntime, workspaceRuntime);
}

export async function migrateWorkspaceRuntimeConfigToEngineGlobal(
  config: ServerConfig,
): Promise<{ changed: boolean }> {
  const rows = await listRuntimeEngineConfigRows(config);
  const workspaceRows = rows.filter((row) =>
    !isEngineGlobalRuntimeConfigId(row.workspaceId)
    && (
      runtimePluginList(row.value).length > 0
      || runtimeDisabledProviderList(row.value).length > 0
      || Object.keys(runtimeExternalDirectory(row.value)).length > 0
      || Object.keys(runtimeProviderMap(row.value)).length > 0
    ),
  );
  if (workspaceRows.length === 0 || config.readOnly) return { changed: false };

  const rowsByAge = [...workspaceRows].sort((left, right) => left.updatedAt - right.updatedAt);
  let changed = false;
  const globalResult = await writeGlobalRuntimeEngineConfig(config, (current) => {
    const plugin = uniqueStrings([
      ...runtimePluginList(current),
      ...workspaceRows.flatMap((row) => runtimePluginList(row.value)),
    ]);
    const disabledProviders = uniqueStrings([
      ...runtimeDisabledProviderList(current),
      ...workspaceRows.flatMap((row) => runtimeDisabledProviderList(row.value)),
    ]);
    const externalDirectory = {
      ...workspaceRows.reduce<Record<string, unknown>>(
        (union, row) => ({ ...union, ...runtimeExternalDirectory(row.value) }),
        {},
      ),
      ...runtimeExternalDirectory(current),
    };
    const provider = {
      ...rowsByAge.reduce<Record<string, unknown>>(
        (union, row) => ({ ...union, ...runtimeProviderMap(row.value) }),
        {},
      ),
      ...runtimeProviderMap(current),
    };
    return {
      ...current,
      ...(plugin.length ? { plugin } : {}),
      ...(disabledProviders.length ? { disabled_providers: disabledProviders } : {}),
      ...(Object.keys(provider).length ? { provider } : {}),
      ...(Object.keys(externalDirectory).length
        ? { permission: { ...(isRecord(current.permission) ? current.permission : {}), external_directory: externalDirectory } }
        : {}),
    };
  });
  changed = globalResult.changed;
  for (const row of workspaceRows) {
    const result = await writeRuntimeEngineConfig(config, row.workspaceId, (current) => {
      const { plugin: _plugin, disabled_providers: _disabledProviders, provider: _provider, permission, ...rest } = current;
      const { external_directory: _externalDirectory, ...permissionRest } = isRecord(permission) ? permission : {};
      return {
        ...rest,
        ...(Object.keys(permissionRest).length ? { permission: permissionRest } : {}),
      };
    });
    changed = result.changed || changed;
  }
  return { changed };
}

export type RuntimeEngineConfigInspection = {
  status: "available" | "database-missing" | "row-missing" | "table-missing" | "unreadable" | "invalid-row";
  config: RuntimeEngineConfig;
};

export type RuntimeEngineConfigInspectionOptions = {
  maxBytes?: number;
  signal?: AbortSignal;
};

const RUNTIME_ENGINE_CONFIG_INSPECTION_MAX_BYTES = 1024 * 1024;
const RUNTIME_ENGINE_CONFIG_INSPECTION_MAX_DEPTH = 32;
const RUNTIME_ENGINE_CONFIG_INSPECTION_MAX_NODES = 20_000;

function inspectionMaxBytes(value: number | undefined): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? value
    : RUNTIME_ENGINE_CONFIG_INSPECTION_MAX_BYTES;
}

function hasBoundedRuntimeConfigStructure(value: unknown): boolean {
  const stack: Array<{ value: unknown; depth: number }> = [{ value, depth: 0 }];
  const visited = new Set<object>();
  let nodes = 0;

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) break;
    nodes += 1;
    if (nodes > RUNTIME_ENGINE_CONFIG_INSPECTION_MAX_NODES) return false;
    if (current.depth > RUNTIME_ENGINE_CONFIG_INSPECTION_MAX_DEPTH) return false;
    if (typeof current.value !== "object" || current.value === null) continue;
    if (visited.has(current.value)) return false;
    visited.add(current.value);

    const children = Array.isArray(current.value)
      ? current.value
      : Object.values(current.value);
    for (const child of children) {
      stack.push({ value: child, depth: current.depth + 1 });
    }
  }
  return true;
}

function inspectRuntimeConfigRow(
  row: unknown,
  maxBytes: number,
): RuntimeEngineConfigInspection {
  if (!isRecord(row)) return { status: "row-missing", config: {} };
  if (
    typeof row.configBytes !== "number"
    || !Number.isSafeInteger(row.configBytes)
    || row.configBytes < 0
  ) {
    return { status: "invalid-row", config: {} };
  }
  if (row.configBytes > maxBytes || typeof row.configJson !== "string") {
    return { status: "invalid-row", config: {} };
  }

  try {
    const parsed = JSON.parse(row.configJson) as unknown;
    if (!isRecord(parsed)) return { status: "invalid-row", config: {} };
    if (!hasBoundedRuntimeConfigStructure(parsed)) {
      return { status: "invalid-row", config: {} };
    }
    if (Object.hasOwn(parsed, "mcp")) {
      if (!isRecord(parsed.mcp) || Object.values(parsed.mcp).some((entry) => !isRecord(entry))) {
        return { status: "invalid-row", config: {} };
      }
    }
    return { status: "available", config: normalizeRuntimeEngineConfig(parsed) };
  } catch {
    return { status: "invalid-row", config: {} };
  }
}

function classifyReadonlySqliteFailure(error: unknown): "table-missing" | "unreadable" {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  return message.includes("no such table") ? "table-missing" : "unreadable";
}

export async function inspectRuntimeEngineConfigState(
  config: ServerConfig,
  workspaceId: string,
  options?: RuntimeEngineConfigInspectionOptions,
): Promise<RuntimeEngineConfigInspection> {
  options?.signal?.throwIfAborted();
  const path = runtimeDbPath(config);
  if (!existsSync(path)) return { status: "database-missing", config: {} };
  const maxBytes = inspectionMaxBytes(options?.maxBytes);

  if (typeof process.versions.bun === "string") {
    const { Database } = await import("bun:sqlite");
    options?.signal?.throwIfAborted();
    try {
      const sqlite = new Database(path, { readonly: true, create: false });
      try {
        const row = sqlite.query(`
          SELECT
            length(CAST(config_json AS BLOB)) AS configBytes,
            CASE
              WHEN length(CAST(config_json AS BLOB)) <= ? THEN config_json
              ELSE NULL
            END AS configJson
          FROM runtime_engine_configs
          WHERE workspace_id = ?
        `).get(maxBytes, workspaceId);
        options?.signal?.throwIfAborted();
        return inspectRuntimeConfigRow(row, maxBytes);
      } finally {
        sqlite.close();
      }
    } catch (error) {
      options?.signal?.throwIfAborted();
      return { status: classifyReadonlySqliteFailure(error), config: {} };
    }
  }

  const { DatabaseSync } = await importNodeSqlite();
  options?.signal?.throwIfAborted();
  try {
    const sqlite = new DatabaseSync(path, { readOnly: true });
    try {
      const row = sqlite.prepare(`
          SELECT
            length(CAST(config_json AS BLOB)) AS configBytes,
            CASE
              WHEN length(CAST(config_json AS BLOB)) <= ? THEN config_json
              ELSE NULL
            END AS configJson
          FROM runtime_engine_configs
          WHERE workspace_id = ?
      `).get(maxBytes, workspaceId);
      options?.signal?.throwIfAborted();
      return inspectRuntimeConfigRow(row, maxBytes);
    } finally {
      sqlite.close();
    }
  } catch (error) {
    options?.signal?.throwIfAborted();
    return { status: classifyReadonlySqliteFailure(error), config: {} };
  }
}

export async function inspectRuntimeEngineConfig(
  config: ServerConfig,
  workspaceId: string,
  options?: RuntimeEngineConfigInspectionOptions,
): Promise<RuntimeEngineConfig> {
  return (await inspectRuntimeEngineConfigState(config, workspaceId, options)).config;
}

const runtimeWrites = new WeakMap<ServerConfig, Promise<unknown>>();
function updateRuntimeConfig(
  config: ServerConfig,
  workspaceId: string,
  updater: (current: RuntimeEngineConfig) => RuntimeEngineConfig,
): Promise<{ config: RuntimeEngineConfig; changed: boolean }> {
  const pending = runtimeWrites.get(config) ?? Promise.resolve();
  const result = pending.catch(() => undefined).then(async () => {
    const row = await runtimeEngineConfigStore.getRow(config, workspaceId);
    const next = normalizeRuntimeEngineConfig(updater(row?.value ?? {}));
    const configJson = runtimeEngineConfigStore.serialize(next);
    if (row?.valueJson === configJson) return { config: next, changed: false };
    const updatedAt = Math.max(Date.now(), (row?.updatedAt ?? 0) + 1);
    await runtimeEngineConfigStore.setSerialized(config, workspaceId, configJson, updatedAt);
    const previousMcp = runtimeMcpMap(parseRuntimeEngineConfig(row?.valueJson ?? "{}"));
    const nextMcp = runtimeMcpMap(next);
    const changedMcpNames = [...new Set([...Object.keys(previousMcp), ...Object.keys(nextMcp)])]
      .filter(name => JSON.stringify(previousMcp[name]) !== JSON.stringify(nextMcp[name]));
    if (changedMcpNames.length) {
      let workspaces = runtimeMcpRevisions.get(config);
      if (!workspaces) {
        workspaces = new Map();
        runtimeMcpRevisions.set(config, workspaces);
      }
      let revisions = workspaces.get(workspaceId);
      if (!revisions) {
        revisions = new Map();
        workspaces.set(workspaceId, revisions);
      }
      for (const name of changedMcpNames) revisions.set(name, updatedAt);
    }
    for (const listener of writeListeners) listener(config, workspaceId, next);
    return { config: next, changed: true };
  });
  runtimeWrites.set(config, result);
  return result;
}

export function writeRuntimeEngineConfig(
  config: ServerConfig,
  workspaceId: string,
  updater: (current: EditableRuntimeEngineConfig) => EditableRuntimeEngineConfig,
): Promise<{ config: RuntimeEngineConfig; changed: boolean }> {
  return updateRuntimeConfig(config, workspaceId, (current) => {
    const { managedPolicy, managedPrompt, ...editable } = current;
    return { ...updater(editable), managedPolicy, managedPrompt };
  });
}

export function clearManagedDesktopPolicy(config: ServerConfig) {
  return updateRuntimeConfig(config, ENGINE_GLOBAL_RUNTIME_CONFIG_ID, (current) => {
    const { managedPolicy: _cleared, ...rest } = current;
    return rest;
  });
}

export function writeManagedDesktopPolicy(config: ServerConfig, policy: DesktopConfig) {
  const validated = desktopConfigSchema.parse(policy);
  return updateRuntimeConfig(config, ENGINE_GLOBAL_RUNTIME_CONFIG_ID, (current) => ({ ...current, managedPolicy: validated }));
}

export function mergeEngineConfigs(
  persisted: Record<string, unknown>,
  runtime: RuntimeEngineConfig,
): Record<string, unknown> {
  const persistedPermission = isRecord(persisted.permission) ? persisted.permission : {};
  const persistedExternalDirectory = isRecord(persistedPermission.external_directory)
    ? persistedPermission.external_directory
    : {};
  const runtimeProvider = runtimeProviderMap(runtime);
  return {
    ...persisted,
    plugin: [
      ...(Array.isArray(persisted.plugin) ? persisted.plugin.filter((item) => typeof item === "string") : []),
      ...runtimePluginList(runtime),
    ],
    disabled_providers: [
      ...(Array.isArray(persisted.disabled_providers) ? persisted.disabled_providers.filter((item) => typeof item === "string") : []),
      ...runtimeDisabledProviderList(runtime),
    ].filter((item, index, list) => list.indexOf(item) === index),
    mcp: {
      ...(isRecord(persisted.mcp) ? persisted.mcp : {}),
      ...runtimeMcpMap(runtime),
    },
    permission: {
      ...persistedPermission,
      external_directory: {
        ...persistedExternalDirectory,
        ...runtimeExternalDirectory(runtime),
      },
    },
    ...(Object.keys(runtimeProvider).length ? { provider: { ...(isRecord(persisted.provider) ? persisted.provider : {}), ...runtimeProvider } } : {}),
    ...(runtime.default_agent ? { default_agent: runtime.default_agent } : {}),
  };
}
