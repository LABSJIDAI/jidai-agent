import { unwrap } from "@/app/lib/engine-client";
import { isEngineV2Client } from "@/app/lib/engine-v2-adapter";
import type { JidaiServerClient } from "@/app/lib/jidai-server";
import type { Client } from "@/app/types";

type WorkspaceType = string;

export type UpdateManagedDisabledProvidersOptions = {
  engineApi: Client | null;
  jidaiClient?: JidaiServerClient | null;
  workspaceId?: string | null;
  workspaceType?: WorkspaceType | null;
  disabledProviders: unknown;
  currentConfig?: unknown;
  removeFallbackKeyWhenEmpty?: boolean;
  markReloadRequired?: () => void;
};

export type UpdateManagedDisabledProvidersResult = {
  managedRuntime: boolean;
  disabledProviders: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeDisabledProviders(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const providers: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const provider = entry.trim();
    if (provider && !providers.includes(provider)) providers.push(provider);
  }
  return providers;
}

export function disabledProvidersFromConfig(config: unknown): string[] {
  return isRecord(config) ? normalizeDisabledProviders(config.disabled_providers) : [];
}

export type ReadManagedDisabledProvidersOptions = {
  engineApi: Client | null;
  jidaiClient?: JidaiServerClient | null;
  workspaceId?: string | null;
  workspaceType?: WorkspaceType | null;
  directory?: string;
};

export async function readManagedDisabledProviders(
  options: ReadManagedDisabledProvidersOptions,
): Promise<string[]> {
  const client = options.engineApi;
  const workspaceId = options.workspaceId?.trim() ?? "";
  const jidaiClient = options.jidaiClient;
  const managedRuntime = Boolean(jidaiClient && workspaceId && options.workspaceType === "local");
  const readRuntime = async () => jidaiClient && managedRuntime
    ? normalizeDisabledProviders((await jidaiClient.getRuntimeDisabledProviders(workspaceId)).disabledProviders)
    : [];
  if (client && isEngineV2Client(client)) return readRuntime();
  if (!client) return [];
  const config = unwrap(await client.config.get(options.directory ? { directory: options.directory } : undefined));
  const fromConfig = disabledProvidersFromConfig(config);
  if (!managedRuntime) return fromConfig;
  const fromRuntime = await readRuntime().catch(() => []);
  return normalizeDisabledProviders([...fromConfig, ...fromRuntime]);
}

function configWithDisabledProviders(
  config: unknown,
  providers: string[],
  removeWhenEmpty: boolean,
): Record<string, unknown> {
  const next = { ...(isRecord(config) ? config : {}) };
  if (providers.length > 0 || !removeWhenEmpty) {
    next.disabled_providers = providers;
  } else {
    delete next.disabled_providers;
  }
  return next;
}

export async function updateManagedDisabledProviders(
  options: UpdateManagedDisabledProvidersOptions,
): Promise<UpdateManagedDisabledProvidersResult> {
  const disabledProviders = normalizeDisabledProviders(options.disabledProviders);
  const workspaceId = options.workspaceId?.trim() ?? "";

  if (options.jidaiClient && workspaceId && options.workspaceType === "local") {
    const result = await options.jidaiClient.setRuntimeDisabledProviders(workspaceId, disabledProviders);
    return { managedRuntime: true, disabledProviders: result.disabledProviders };
  }

  const client = options.engineApi;
  if (!client) throw new Error("Jidai client is not connected.");
  const currentConfig = options.currentConfig ?? unwrap(await client.config.get());
  await client.config.update({
    config: configWithDisabledProviders(
      currentConfig,
      disabledProviders,
      options.removeFallbackKeyWhenEmpty === true,
    ),
  });
  return { managedRuntime: false, disabledProviders };
}
