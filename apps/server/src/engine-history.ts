import { stat } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { engineDataDirs } from "@jidai/paths";
import { isolatedEngineV1Database } from "./managed-engine.js";
import { importNodeSqlite } from "./runtime-db.js";

export function engineV1DatabasePath(env: NodeJS.ProcessEnv = process.env): string {
  const isolated = env === process.env ? isolatedEngineV1Database() : undefined;
  if (isolated) return isolated;
  if (env.JIDAI_ENGINE_DB?.trim()) return resolve(env.JIDAI_ENGINE_DB);
  return join(engineDataDirs({ env })[0], "engine.db");
}

async function openReadOnlyDatabase(database: string) {
  return typeof process.versions.bun === "string"
    ? new (await import("bun:sqlite")).Database(database, { readonly: true })
    : new (await importNodeSqlite()).DatabaseSync(database, { readOnly: true });
}

const adoptedHosts = new WeakSet<object>();

export function adoptOriginalHistory(host: object): void { adoptedHosts.add(host); }

export async function originalHistoryUsesV2(host?: object): Promise<boolean> {
  if (host && adoptedHosts.has(host)) return true;
  const database = engineV1DatabasePath();
  try { await stat(database); }
  catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return false;
    throw error;
  }
  const db = await openReadOnlyDatabase(database);
  try { return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'session_v2'").get()); }
  finally { db.close(); }
}

export async function v1ChatDirectory(database: string, id: string): Promise<string | null> {
  try {
    const db = await openReadOnlyDatabase(database);
    try {
      const row: unknown = db.prepare("SELECT directory, parent_id FROM session WHERE id = ?").get(id);
      return typeof row === "object" && row !== null
        && "parent_id" in row && row.parent_id === null
        && "directory" in row && typeof row.directory === "string" && isAbsolute(row.directory)
        ? row.directory : null;
    } finally { db.close(); }
  } catch {
    return null;
  }
}
