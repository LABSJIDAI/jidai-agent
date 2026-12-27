import { LOCAL_MODEL_PROVIDER_IDS } from "@jidai/types/den/desktop-policies-runtime";
import { materializeLegacyFastProviders } from "@jidai/types/cloud-model-fast";
import { isManagedPolicyPlugin } from "./managed-policy-plugin.js";
import { ORGANIZATION_PROVIDER_ID, organizationAllowlistsProviders, organizationProviderGate } from "./organization-provider-gate.js";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import {
  jidaiExtensionsPreviewPluginPath,
  jidaiCapabilitiesKnowledgePluginPath,
  jidaiAnthropicAdaptiveThinkingPluginPath,
  jidaiAnthropicToolSchemaPluginPath,
  jidaiTitleRecoveryPluginPath,
  jidaiGatewayQuotaPluginPath,
  jidaiOfficeAttachmentsPluginPath,
  jidaiSpreadsheetsPluginPath,
  jidaiChromeDevtoolsPluginPath,
  jidaiComputerUsePluginPath,
  jidaiPdfAttachmentsPluginPath,
  jidaiPrivateValuesPluginPath,
} from "./jidai-extensions-plugin-path.js";
import type { ServerConfig } from "./types.js";
import { runtimeStorageDir } from "./runtime-db.js";
import {
  onRuntimeEngineConfigWrite,
  isEngineGlobalRuntimeConfigId,
  readGlobalRuntimeEngineConfig,
  runtimeDisabledProviderList,
  runtimeMcpMap,
  runtimeProviderMap,
  runtimePluginList,
  type RuntimeEngineConfig,
} from "./runtime-engine-config-store.js";
import { CONNECT_MCP_SERVER_NAME_PREFIX } from "./connect-mcp-server-catalog.js";
import { appendOrganizationPrompts, JIDAI_AGENT_PROMPT } from "./jidai-agent-prompt.js";

export async function buildJidaiRuntimeConfigObject(
  config?: ServerConfig,
): Promise<Record<string, unknown>> {
  const runtimeConfig = config ? await readGlobalRuntimeEngineConfig(config) : {};
  return buildJidaiRuntimeConfigObjectFromSnapshot(runtimeConfig);
}

export function buildJidaiRuntimeConfigObjectFromSnapshot(
  runtimeConfig: RuntimeEngineConfig,
): Record<string, unknown> {
  const disabledProviders = runtimeDisabledProviderList(runtimeConfig);
  const { managedPolicy, managedPrompt, ...engineConfig } = runtimeConfig;
  const provider = materializeLegacyFastProviders(runtimeProviderMap(runtimeConfig));
  const allowsProvider = organizationProviderGate(managedPolicy);
  const allowlist = allowsProvider && organizationAllowlistsProviders(managedPolicy);
  const blockedLocal = allowsProvider && !allowlist ? LOCAL_MODEL_PROVIDER_IDS.filter((id) => !allowsProvider(id)) : [];
  return {
    ...engineConfig,
    ...(allowlist ? { enabled_providers: [
      ...Object.keys(provider).filter((id) => ORGANIZATION_PROVIDER_ID.test(id)),
      ...LOCAL_MODEL_PROVIDER_IDS.filter((id) => allowsProvider(id)),
    ] } : {}),
    permission: { ...engineConfig.permission },
    default_agent: runtimeConfig.default_agent ?? "jidai",
    agent: {
      jidai: {
        description: "Jidai default agent",
        mode: "primary",
        temperature: 0.2,
        prompt: appendOrganizationPrompts(JIDAI_AGENT_PROMPT, managedPrompt),
        permission: {
          skill: {
            "get-started": "deny",
            "command-creator": "deny",
            "agent-creator": "deny",
            "plugin-creator": "deny",
          },
        },
      },
    },
    plugin: [
      jidaiChromeDevtoolsPluginPath(),
      jidaiComputerUsePluginPath(),
      jidaiCapabilitiesKnowledgePluginPath(),
      jidaiExtensionsPreviewPluginPath(),
      jidaiOfficeAttachmentsPluginPath(),
      jidaiSpreadsheetsPluginPath(),
      jidaiPdfAttachmentsPluginPath(),
      jidaiAnthropicAdaptiveThinkingPluginPath(),
      jidaiAnthropicToolSchemaPluginPath(),
      jidaiTitleRecoveryPluginPath(),
      jidaiGatewayQuotaPluginPath(),
      ...runtimePluginList(runtimeConfig).filter((plugin) => !isManagedPolicyPlugin(plugin)),
      jidaiPrivateValuesPluginPath(),
    ],
    ...(disabledProviders.length || blockedLocal.length ? { disabled_providers: [...new Set([...disabledProviders, ...blockedLocal])] } : {}),
    mcp: Object.fromEntries(Object.entries(runtimeMcpMap(runtimeConfig))
      .filter(([name]) => !name.startsWith(CONNECT_MCP_SERVER_NAME_PREFIX))),
    ...(Object.keys(provider).length ? { provider } : {}),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stableJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableJsonValue);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, stableJsonValue(value[key])]),
  );
}

function stableStringify(value: unknown): string {
  return JSON.stringify(stableJsonValue(value));
}

export async function buildJidaiRuntimeConfig(config?: ServerConfig): Promise<string> {
  return stableStringify(await buildJidaiRuntimeConfigObject(config));
}

export function jidaiRuntimeConfigFilePath(config: ServerConfig): string {
  return join(runtimeStorageDir(config), "runtime-engine-config.json");
}

export interface JidaiRuntimeConfigWriteResult {
  path: string;
  changed: boolean;
}

const fileWriteQueue = new Map<string, Promise<JidaiRuntimeConfigWriteResult>>();

export async function writeJidaiRuntimeConfigFile(
  config: ServerConfig,
): Promise<JidaiRuntimeConfigWriteResult> {
  const path = jidaiRuntimeConfigFilePath(config);
  const job = async () => {
    const content = await buildJidaiRuntimeConfig(config);
    const current = await readFile(path, "utf8").catch(() => undefined);
    if (current === content) return { path, changed: false };
    await mkdir(runtimeStorageDir(config), { recursive: true });
    const tmp = `${path}.${randomUUID()}.tmp`;
    await writeFile(tmp, content, "utf8");
    await rename(tmp, path);
    return { path, changed: true };
  };
  const previous = fileWriteQueue.get(path) ?? Promise.resolve();
  const next = previous.then(job, job);
  fileWriteQueue.set(path, next);
  return await next;
}

export function keepJidaiRuntimeConfigFileFresh(config: ServerConfig): () => void {
  return onRuntimeEngineConfigWrite((writeConfig, writtenWorkspaceId) => {
    if (!isEngineGlobalRuntimeConfigId(writtenWorkspaceId)) return;
    void writeJidaiRuntimeConfigFile(writeConfig).catch(() => undefined);
  });
}
