import { join, relative } from "node:path";
import { readdir } from "node:fs/promises";
import { ENGINE_FOLDERS, globalEngineConfigDir } from "@jidai/paths";
import type { PluginItem, ServerConfig } from "./types.js";
import { readJsoncFile } from "./jsonc.js";
import { engineConfigPath } from "./workspace-files.js";
import { exists } from "./utils.js";
import { validatePluginSpec } from "./validators.js";
import {
  readEffectiveRuntimeEngineConfig,
  readGlobalRuntimeEngineConfig,
  runtimePluginList,
  writeGlobalRuntimeEngineConfig,
} from "./runtime-engine-config-store.js";

export function normalizePluginSpec(spec: string): string {
  const trimmed = spec.trim();
  if (trimmed.startsWith("file:") || trimmed.startsWith("http:") || trimmed.startsWith("https:") || trimmed.startsWith("git:")) {
    return trimmed;
  }
  if (trimmed.startsWith("/")) {
    return trimmed;
  }
  if (trimmed.startsWith("@")) {
    const atIndex = trimmed.indexOf("@", 1);
    return atIndex > 0 ? trimmed.slice(0, atIndex) : trimmed;
  }
  const atIndex = trimmed.indexOf("@");
  return atIndex > 0 ? trimmed.slice(0, atIndex) : trimmed;
}

function pluginListFromConfig(config: Record<string, unknown>): string[] {
  const plugin = config.plugin;
  if (typeof plugin === "string") return [plugin];
  if (Array.isArray(plugin)) return plugin.filter((item) => typeof item === "string") as string[];
  return [];
}

async function listPluginFiles(dir: string, scope: "project" | "global", workspaceRoot?: string): Promise<PluginItem[]> {
  if (!(await exists(dir))) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  const items: PluginItem[] = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (!entry.name.endsWith(".js") && !entry.name.endsWith(".ts")) continue;
    const absolutePath = join(dir, entry.name);
    const relativePath = workspaceRoot ? relative(workspaceRoot, absolutePath) : absolutePath;
    items.push({
      spec: `file://${absolutePath}`,
      source: scope === "project" ? "dir.project" : "dir.global",
      scope,
      path: relativePath,
    });
  }
  return items;
}

export async function listPlugins(serverConfig: ServerConfig, workspaceId: string, workspaceRoot: string, includeGlobal: boolean): Promise<{ items: PluginItem[]; loadOrder: string[] }> {
  // Plugins are programs. Those in a folder came with it, and the engine leaves them alone.
  const runtimeSpecs = runtimePluginList(await readEffectiveRuntimeEngineConfig(serverConfig, workspaceId));
  const items: PluginItem[] = [];
  const seen = new Set<string>();
  for (const spec of runtimeSpecs) {
    const normalized = normalizePluginSpec(spec);
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    items.push({
      spec,
      source: "config",
      scope: "project",
    });
  }

  if (includeGlobal) {
    const globalDir = join(globalEngineConfigDir(), "plugins");
    items.push(...(await listPluginFiles(globalDir, "global")));
  }

  return {
    items,
    loadOrder: ["config.global", "config.project", "dir.global", "dir.project"],
  };
}

export async function addPlugin(serverConfig: ServerConfig, spec: string): Promise<boolean> {
  validatePluginSpec(spec);
  const runtimeConfig = await readGlobalRuntimeEngineConfig(serverConfig);
  const pluginSpecs = runtimePluginList(runtimeConfig);
  const normalized = normalizePluginSpec(spec);
  const existing = pluginSpecs.find((item) => normalizePluginSpec(item) === normalized);
  if (existing) return false;
  pluginSpecs.push(spec);
  await writeGlobalRuntimeEngineConfig(serverConfig, (current) => ({ ...current, plugin: pluginSpecs }));
  return true;
}

export async function removePlugin(serverConfig: ServerConfig, name: string): Promise<boolean> {
  const runtimeConfig = await readGlobalRuntimeEngineConfig(serverConfig);
  const pluginSpecs = runtimePluginList(runtimeConfig);
  const normalized = normalizePluginSpec(name);
  const filtered = pluginSpecs.filter((item) => normalizePluginSpec(item) !== normalized);
  if (filtered.length === pluginSpecs.length) return false;
  await writeGlobalRuntimeEngineConfig(serverConfig, (current) => ({ ...current, plugin: filtered }));
  return true;
}
