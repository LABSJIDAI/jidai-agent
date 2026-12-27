import { createHash, webcrypto } from "node:crypto";
import { withCloudCodingWorkerProof } from "./cloud-coding-worker-proof.js";
import { readFile } from "node:fs/promises";
import type { createOpencodeClient as createEngineClient, McpStatus, ToolIds, ToolList } from "@opencode-ai/sdk/v2/client";
import type { ConnectMcpCatalogDiagnostic } from "./connect-mcp-server-catalog.js";
import { diagnoseMcpToolDenies, type McpToolDeny } from "./mcp.js";
import { jidaiPluginPath } from "./jidai-extensions-plugin-path.js";
import { sanitizeDiagnosticString, sanitizeDiagnosticValue } from "./diagnostic-sanitizer.js";
import {
  ENGINE_GLOBAL_RUNTIME_CONFIG_ID,
  listRuntimeEngineConfigRows,
  readGlobalRuntimeEngineConfig,
  readRuntimeEngineConfig,
  runtimeMcpMap,
  writeGlobalRuntimeEngineConfig,
  writeRuntimeEngineConfig,
} from "./runtime-engine-config-store.js";
import { externalFetch } from "./server-fetch.js";
import type { ServerConfig, WorkspaceInfo } from "./types.js";
import { validateMcpConfig } from "./validators.js";

export const JIDAI_CLOUD_MCP_NAME = "jidai-cloud";
export const JIDAI_CLOUD_EXPECTED_TOOLS = [
  "jidai-cloud_search_capabilities",
  "jidai-cloud_execute_capability",
] satisfies string[];
const JIDAI_CLOUD_DIRECT_TOOL_NAMES = [
  "search_capabilities",
  "execute_capability",
] satisfies string[];
export const JIDAI_CLOUD_PLUGIN_CANARIES = [
  "jidai_docs_search",
  "jidai_query",
] satisfies string[];

export const CLOUD_MCP_PROBE_TIMEOUT_MS = 15_000;
function engineProbeTimeoutMs(): number {
  return Number(process.env.JIDAI_CLOUD_MCP_PROBE_TIMEOUT_MS ?? "") || CLOUD_MCP_PROBE_TIMEOUT_MS;
}

type WorkspaceEngineClient = ReturnType<typeof createEngineClient>;

function legacyClient(client: WorkspaceEngineClient | undefined): WorkspaceEngineClient {
  if (!client) throw new Error("No legacy engine client is configured for this workspace");
  return client;
}

export type CloudMcpNativeEngine = {
  version: string;
  request: (path: string, directory: string | null, method?: "GET" | "POST") => Promise<unknown>;
};
export type CloudMcpNativeEngineResolver = (workspace: WorkspaceInfo) => CloudMcpNativeEngine | undefined;

export type CloudMcpProviderModelContext = {
  provider: string;
  model: string;
};

export type CloudMcpFailureStage =
  | "prerequisites"
  | "token_mint"
  | "desired_config"
  | "engine_delivery"
  | "transport_auth"
  | "tool_registration"
  | "provider_projection"
  | "plugin_load"
  | "steering";

export type CloudMcpFailureCode =
  | "cloud_mcp_missing"
  | "cloud_mcp_disabled"
  | "cloud_endpoint_invalid"
  | "cloud_token_org_mismatch"
  | "cloud_mcp_needs_auth"
  | "missing_mcp_token"
  | "invalid_mcp_token"
  | "mcp_session_revoked"
  | "mcp_membership_revoked"
  | "insufficient_mcp_scope"
  | "wrong_mcp_resource"
  | "engine_down"
  | "engine_mcp_sync_failed"
  | "provider_tool_projection_missing"
  | "cloud_steering_stale"
  | "cloud_desired_missing"
  | "workspace_directory_ambiguous"
  | "engine_not_set_up"
  | "engine_no_answer"
  | "cloud_status_missing"
  | "cloud_disabled"
  | "jidai_cloud_auth_required"
  | "jidai_cloud_auth_invalid"
  | "jidai_cloud_token_expired"
  | "jidai_cloud_membership_required"
  | "jidai_cloud_scope_missing"
  | "jidai_cloud_resource_forbidden"
  | "jidai_cloud_resource_not_found"
  | "jidai_cloud_client_registration_required"
  | "cloud_connection_failed"
  | "cloud_registration_failed"
  | "cloud_tools_denied"
  | "engine_tool_ids_unsupported"
  | "engine_tool_ids_unavailable"
  | "probe_unreachable"
  | "cloud_tools_missing"
  | "provider_projection_unavailable"
  | "provider_projection_missing"
  | "extensions_plugin_missing";

export type CloudMcpHealthPhase =
  | "missing_desired"
  | "workspace_ambiguous"
  | "engine_unconfigured"
  | "engine_unreachable"
  | "engine_missing"
  | "engine_disabled"
  | "engine_needs_auth"
  | "engine_needs_client_registration"
  | "engine_failed"
  | "registration_failed"
  | "denied_by_tools"
  | "tool_ids_unsupported"
  | "cloud_tools_missing"
  | "provider_projection_missing"
  | "extensions_plugin_missing"
  | "ready";

export type CloudMcpFailure = {
  code: CloudMcpFailureCode;
  stage: CloudMcpFailureStage;
  retryable: boolean;
  recommendedAction: string;
  message: string;
  aliases?: string[];
  requestId?: string;
  referenceId?: string;
  details?: unknown;
};

export type CloudMcpLiveStatusObserver = (
  config: ServerConfig,
  workspace: WorkspaceInfo,
  name: string,
  mcpConfig: Record<string, unknown>,
  status: string,
  errorSummary?: string | null,
) => void;

export type CloudMcpServerMetadata = {
  serverVersion?: string;
  expectedEngineVersion?: string;
};

export type CloudMcpCompatibilitySnapshot = {
  jidai: {
    serverVersion: string | null;
    app: Record<string, string | number | boolean | null> | null;
  };
  engine: {
    expectedVersion: string | null;
    actualVersion: string | null;
    probe: "ok" | "unavailable" | "not_checked";
    error?: unknown;
  };
  pluginFileHashes: Array<{
    name: string;
    sha256: string | null;
    error?: string;
  }>;
  supportedFeatures: {
    dynamicMcp: boolean;
    directoryScoping: boolean;
    toolIds: boolean;
    providerToolProjection: boolean;
    pluginCanaries: boolean;
  };
  experimentalToolIds: CloudMcpExperimentalToolIdsSnapshot;
  experimentalProviderTools: CloudMcpExperimentalProviderToolsSnapshot;
};

export type CloudMcpExperimentalToolIdsSnapshot = {
  checked: boolean;
  expected: string[];
  present: string[];
  missing: string[];
  includesMcpTools: boolean | null;
  limitation?: string;
  error?: unknown;
};

export type CloudMcpExperimentalProviderToolsSnapshot = {
  checked: boolean;
  provider?: string;
  model?: string;
  expected: string[];
  present: string[];
  missing: string[];
  includesMcpTools: boolean | null;
  limitation?: string;
  error?: unknown;
};

export type CloudMcpHealth = {
  schemaVersion: 1;
  phase: CloudMcpHealthPhase;
  usable: boolean;
  usableByCurrentModel: boolean | null;
  connectCatalogEnabled: boolean;
  appHostAuthorizationReady: boolean | null;
  connectCatalogDiagnostic?: ConnectMcpCatalogDiagnostic;
  workspace: {
    id: string;
    type: WorkspaceInfo["workspaceType"];
    directory: string | null;
    path: string;
  };
  desired: {
    present: boolean;
    name: typeof JIDAI_CLOUD_MCP_NAME;
    revision: string | null;
    config: RedactedCloudMcpConfig | null;
    token: CloudMcpTokenHealth;
    org?: Record<string, string | number | boolean | null>;
    app?: Record<string, string | number | boolean | null>;
    updatedAt?: number;
  };
  delivery: CloudMcpDeliverySnapshot;
  engine: {
    status: "not_checked" | "missing" | "connected" | "disabled" | "failed" | "needs_auth" | "needs_client_registration" | "unreachable" | "unknown";
    error?: unknown;
  };
  engineInspection: CloudMcpEngineInspection;
  tools: {
    expected: string[];
    present: string[];
    missing: string[];
    direct: {
      checked: boolean;
      source: "mcp_tools_list";
      expected: string[];
      present: string[];
      missing: string[];
      trace?: CloudMcpProbeTrace;
      error?: unknown;
      failure?: CloudMcpFailure;
    };
    providerProjection: {
      checked: boolean;
      provider?: string;
      model?: string;
      source?: "experimental_tool" | "provider_capability";
      limitation?: string;
      modelExists?: boolean;
      toolCalling?: boolean | null;
      present: string[];
      missing: string[];
      error?: unknown;
    };
  };
  pluginCanaries: {
    expected: string[];
    present: string[];
    missing: string[];
  };
  compatibility: CloudMcpCompatibilitySnapshot;
  toolDenies: McpToolDeny[];
  firstFailure: CloudMcpFailure | null;
  checkedAt: string;
  durationMs: number;
};

type RedactedCloudMcpConfig = {
  type: "remote";
  url: string;
  enabled?: boolean;
  oauth?: false | true | "configured";
  timeout?: number;
  headers?: {
    keys: string[];
    authorizationPresent: boolean;
  };
};

type CloudMcpTokenHealth = {
  present: boolean;
  metadata: Record<string, string | number | boolean | null>;
};

type CloudMcpDesiredMetadata = {
  token: CloudMcpTokenHealth;
  org?: Record<string, string | number | boolean | null>;
  app?: Record<string, string | number | boolean | null>;
  connectCatalogEnabled: boolean;
  trigger?: string;
  updatedAt: number;
};

type CloudMcpDeliveryStateName = "not_desired" | "pending" | "registering" | "ready" | "failed" | "stale";

export type CloudMcpDeliverySnapshot = {
  state: CloudMcpDeliveryStateName;
  desiredRevision: string | null;
  appliedRevision: string | null;
  updatedAt: number | null;
  appliedAt: number | null;
  lastAttemptAt: number | null;
  trigger?: string;
  failure?: CloudMcpFailure;
};

type CloudMcpDeliveryEntry = {
  workspaceId: string;
  directory: string | null;
  desiredRevision: string;
  metadata: CloudMcpDesiredMetadata;
  state: CloudMcpDeliveryStateName;
  updatedAt: number;
  appliedRevision?: string;
  appliedAt?: number;
  lastAttemptAt?: number;
  trigger?: string;
  failure?: CloudMcpFailure;
};

type CloudMcpDesiredState = {
  present: boolean;
  revision: string | null;
  config: Record<string, unknown> | null;
  redactedConfig: RedactedCloudMcpConfig | null;
  metadata: CloudMcpDesiredMetadata;
  validationProblem?: CloudMcpValidationProblem;
};

type CloudMcpValidationProblem = {
  code: CloudMcpFailureCode;
  stage: "desired_config";
  retryable: boolean;
  recommendedAction: string;
  message: string;
  aliases?: string[];
  details?: unknown;
};

type ToolSnapshot = {
  expected: string[];
  present: string[];
  missing: string[];
};

export type CloudMcpEngineServerStatus = {
  name: string;
  status: string;
  error?: string;
};

export type CloudMcpEngineInspection = {
  checked: boolean;
  cloudPresent?: boolean;
  serverCount?: number;
  servers?: CloudMcpEngineServerStatus[];
};

export type CloudMcpProbeStepName = "initialize" | "initialized_notice" | "tools_list";

export type CloudMcpProbeStep = {
  step: CloudMcpProbeStepName;
  ok: boolean;
  httpStatus?: number;
  latencyMs: number;
  error?: unknown;
};

export type CloudMcpProbeTrace = {
  endpoint: string | null;
  startedAt: string;
  latencyMs: number;
  protocolVersion: string | null;
  serverInfo: { name: string | null; version: string | null } | null;
  steps: CloudMcpProbeStep[];
};

type DirectCloudToolsSnapshot = {
  checked: boolean;
  source: "mcp_tools_list";
  expected: string[];
  present: string[];
  missing: string[];
  trace?: CloudMcpProbeTrace;
  error?: unknown;
  failure?: CloudMcpFailure;
};

export const DIRECT_CLOUD_TOOLS_CACHE_TTL_MS = 3 * 60 * 1_000;
const DIRECT_CLOUD_TOOLS_CACHE_MAX_ENTRIES = 64;

type CachedDirectCloudToolsProbe = {
  value: DirectCloudToolsSnapshot;
  expiresAt: number;
};

const directCloudToolsProbeFlights = new Map<string, Promise<DirectCloudToolsSnapshot>>();
const directCloudToolsProbeCache = new Map<string, CachedDirectCloudToolsProbe>();

export function clearJidaiCloudMcpProbeFlights(): void {
  directCloudToolsProbeFlights.clear();
  directCloudToolsProbeCache.clear();
}

type ProviderProjectionSnapshot = {
  checked: boolean;
  provider?: string;
  model?: string;
  source?: "experimental_tool" | "provider_capability";
  limitation?: string;
  modelExists?: boolean;
  toolCalling?: boolean | null;
  present: string[];
  missing: string[];
  error?: unknown;
  failure?: CloudMcpFailure;
};

type Inspection = {
  engine: CloudMcpHealth["engine"];
  engineInspection: CloudMcpEngineInspection;
  tools: ToolSnapshot;
  directTools: DirectCloudToolsSnapshot;
  providerProjection: ProviderProjectionSnapshot;
  pluginCanaries: ToolSnapshot;
  experimentalToolIds: CloudMcpExperimentalToolIdsSnapshot;
  experimentalProviderTools: CloudMcpExperimentalProviderToolsSnapshot;
  engineVersion: CloudMcpCompatibilitySnapshot["engine"];
  failures: CloudMcpFailure[];
};

export class CloudMcpDeliveryStateStore {
  private entries = new Map<string, CloudMcpDeliveryEntry>();

  snapshot(workspace: WorkspaceInfo, directory: string | null, desiredRevision: string | null): CloudMcpDeliverySnapshot {
    if (!desiredRevision) {
      return {
        state: "not_desired",
        desiredRevision: null,
        appliedRevision: null,
        updatedAt: null,
        appliedAt: null,
        lastAttemptAt: null,
      };
    }
    const entry = this.entries.get(this.key(workspace.id, directory));
    if (!entry || entry.desiredRevision !== desiredRevision) {
      return {
        state: "pending",
        desiredRevision,
        appliedRevision: null,
        updatedAt: entry?.updatedAt ?? null,
        appliedAt: null,
        lastAttemptAt: entry?.lastAttemptAt ?? null,
        ...(entry?.trigger ? { trigger: entry.trigger } : {}),
      };
    }
    return this.entrySnapshot(entry);
  }

  metadata(workspace: WorkspaceInfo, directory: string | null, desiredRevision: string | null): CloudMcpDesiredMetadata | null {
    if (!desiredRevision) return null;
    const entry = this.entries.get(this.key(workspace.id, directory));
    if (!entry || entry.desiredRevision !== desiredRevision) return null;
    return entry.metadata;
  }

  latestMetadata(workspace: WorkspaceInfo, directory: string | null): CloudMcpDesiredMetadata | null {
    return this.entries.get(this.key(workspace.id, directory))?.metadata ?? null;
  }

  markDesired(
    workspace: WorkspaceInfo,
    directory: string | null,
    desiredRevision: string,
    metadata: CloudMcpDesiredMetadata,
  ): CloudMcpDeliverySnapshot {
    const now = Date.now();
    const key = this.key(workspace.id, directory);
    const existing = this.entries.get(key);
    const entry: CloudMcpDeliveryEntry = {
      workspaceId: workspace.id,
      directory,
      desiredRevision,
      metadata,
      state: existing?.appliedRevision === desiredRevision ? "ready" : "pending",
      updatedAt: now,
      appliedRevision: existing?.appliedRevision === desiredRevision ? existing.appliedRevision : undefined,
      appliedAt: existing?.appliedRevision === desiredRevision ? existing.appliedAt : undefined,
      lastAttemptAt: existing?.lastAttemptAt,
      trigger: metadata.trigger,
    };
    this.entries.set(key, entry);
    return this.entrySnapshot(entry);
  }

  markRegistering(workspace: WorkspaceInfo, directory: string | null, desiredRevision: string): void {
    this.update(workspace.id, directory, desiredRevision, (entry) => ({
      ...entry,
      state: "registering",
      lastAttemptAt: Date.now(),
      failure: undefined,
    }));
  }

  markReady(workspace: WorkspaceInfo, directory: string | null, desiredRevision: string): void {
    const now = Date.now();
    this.update(workspace.id, directory, desiredRevision, (entry) => ({
      ...entry,
      state: "ready",
      appliedRevision: desiredRevision,
      appliedAt: now,
      updatedAt: now,
      failure: undefined,
    }));
  }

  markFailed(workspace: WorkspaceInfo, directory: string | null, desiredRevision: string, failure: CloudMcpFailure): void {
    const now = Date.now();
    this.update(workspace.id, directory, desiredRevision, (entry) => ({
      ...entry,
      state: "failed",
      updatedAt: now,
      lastAttemptAt: now,
      failure,
      appliedRevision: entry.appliedRevision === desiredRevision ? entry.appliedRevision : undefined,
      appliedAt: entry.appliedRevision === desiredRevision ? entry.appliedAt : undefined,
    }));
  }

  markWorkspaceStale(workspace: WorkspaceInfo, directory: string | null): void {
    const entry = this.entries.get(this.key(workspace.id, directory));
    if (!entry) return;
    this.entries.set(this.key(workspace.id, directory), {
      ...entry,
      state: "stale",
      appliedRevision: undefined,
      appliedAt: undefined,
      updatedAt: Date.now(),
    });
  }

  clear(): void {
    this.entries.clear();
  }

  private key(workspaceId: string, directory: string | null): string {
    return `${workspaceId}\0${directory ?? ""}`;
  }

  private update(
    workspaceId: string,
    directory: string | null,
    desiredRevision: string,
    updater: (entry: CloudMcpDeliveryEntry) => CloudMcpDeliveryEntry,
  ): void {
    const key = this.key(workspaceId, directory);
    const entry = this.entries.get(key);
    if (!entry || entry.desiredRevision !== desiredRevision) return;
    this.entries.set(key, updater(entry));
  }

  private entrySnapshot(entry: CloudMcpDeliveryEntry): CloudMcpDeliverySnapshot {
    return {
      state: entry.state,
      desiredRevision: entry.desiredRevision,
      appliedRevision: entry.appliedRevision ?? null,
      updatedAt: entry.updatedAt,
      appliedAt: entry.appliedAt ?? null,
      lastAttemptAt: entry.lastAttemptAt ?? null,
      ...(entry.trigger ? { trigger: entry.trigger } : {}),
      ...(entry.failure ? { failure: entry.failure } : {}),
    };
  }
}

export const cloudMcpDeliveryState = new CloudMcpDeliveryStateStore();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hashString(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function authorizationHeader(config: Record<string, unknown>): string | null {
  const headers = isRecord(config.headers) ? config.headers : null;
  if (!headers) return null;
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === "authorization" && typeof value === "string") return value;
  }
  return null;
}

export function cloudMcpTokenHealthFromConfig(config: Record<string, unknown> | null, metadata?: Record<string, string | number | boolean | null>): CloudMcpTokenHealth {
  const authorization = config ? authorizationHeader(config) : null;
  const tokenMetadata: Record<string, string | number | boolean | null> = { ...(metadata ?? {}) };
  return {
    present: Boolean(authorization) || Object.keys(tokenMetadata).length > 0,
    metadata: tokenMetadata,
  };
}

function defaultDesiredMetadata(config: Record<string, unknown> | null, connectCatalogEnabled: boolean): CloudMcpDesiredMetadata {
  return {
    token: cloudMcpTokenHealthFromConfig(config),
    connectCatalogEnabled,
    updatedAt: Date.now(),
  };
}

function normalizeCloudEndpointUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.search || url.hash) return null;
    const normalizedPath = url.pathname.replace(/\/+$/, "") || "/";
    if (!normalizedPath.endsWith("/mcp/agent")) return null;
    if (url.protocol === "https:" && url.hostname.toLowerCase() === "app.cloud.invalid" && normalizedPath === "/api/den/mcp/agent") {
      url.hostname = "api.app.cloud.invalid";
      url.pathname = "/mcp/agent";
      return url.toString();
    }
    url.pathname = normalizedPath;
    return url.toString();
  } catch {
    return null;
  }
}

function canonicalizeCloudMcpConfig(config: Record<string, unknown>): Record<string, unknown> {
  const url = readString(config.url);
  const normalizedUrl = url ? normalizeCloudEndpointUrl(url) : null;
  return normalizedUrl ? { ...config, url: normalizedUrl } : config;
}

const BUILT_IN_CLOUD_MCP_ORIGINS = new Set([
  "https://api.cloud.invalid",
  "https://api.app.cloud.invalid",
]);

function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return normalized === "localhost" || normalized === "127.0.0.1" || normalized === "[::1]" || normalized === "::1";
}

export async function isTrustedCloudMcpEndpointForGlobalPersist(rawUrl: string): Promise<boolean> {
  const normalized = normalizeCloudEndpointUrl(rawUrl);
  if (!normalized) return true;
  let url: URL;
  try {
    url = new URL(normalized);
  } catch {
    return true;
  }
  if (isLoopbackHostname(url.hostname)) return true;
  if (url.protocol !== "https:") return false;
  if (BUILT_IN_CLOUD_MCP_ORIGINS.has(url.origin)) return true;
  const { isActivatedEnterpriseDenOrigin } = await import("./enterprise-den-origin.js");
  return await isActivatedEnterpriseDenOrigin(url.origin);
}

function strictCloudMcpDesiredConfigProblem(config: Record<string, unknown>, metadata: CloudMcpDesiredMetadata): CloudMcpValidationProblem | null {
  if (config.type !== "remote") {
    return {
      code: "cloud_endpoint_invalid",
      stage: "desired_config",
      retryable: false,
      recommendedAction: "Reconnect Jidai Cloud",
      message: "jidai-cloud must be configured as a remote MCP endpoint.",
      details: { type: typeof config.type === "string" ? config.type : null },
    };
  }

  if (config.enabled !== true) {
    return {
      code: "cloud_mcp_disabled",
      stage: "desired_config",
      retryable: false,
      recommendedAction: "Enable Agent access in Settings → Connect",
      message: "jidai-cloud desired config is disabled.",
      aliases: ["cloud_disabled"],
      details: { enabled: config.enabled ?? null },
    };
  }

  const url = readString(config.url);
  const normalizedUrl = url ? normalizeCloudEndpointUrl(url) : null;
  if (!url || !normalizedUrl) {
    return {
      code: "cloud_endpoint_invalid",
      stage: "desired_config",
      retryable: false,
      recommendedAction: "Reconnect Jidai Cloud",
      message: "jidai-cloud URL must be a valid http(s) endpoint at /mcp/agent.",
      details: { url: typeof config.url === "string" ? sanitizeDiagnosticString(config.url) : null },
    };
  }

  const authorization = authorizationHeader(config)?.trim();
  if (!authorization) {
    return {
      code: "invalid_mcp_token",
      stage: "desired_config",
      retryable: false,
      recommendedAction: "Reconnect Jidai Cloud",
      message: "jidai-cloud desired config is missing an Authorization header.",
      aliases: ["jidai_cloud_auth_required"],
    };
  }

  if (config.oauth !== false) {
    return {
      code: "invalid_mcp_token",
      stage: "desired_config",
      retryable: false,
      recommendedAction: "Reconnect Jidai Cloud",
      message: "jidai-cloud desired config must use the minted bearer token, not OAuth.",
      aliases: ["jidai_cloud_auth_invalid"],
      details: { oauth: config.oauth === undefined ? "missing" : "configured" },
    };
  }

  const tokenOrganizationId = typeof metadata.token.metadata.organizationId === "string" ? metadata.token.metadata.organizationId.trim() : "";
  const activeOrganizationId = typeof metadata.org?.id === "string" ? metadata.org.id.trim() : "";
  if (tokenOrganizationId && activeOrganizationId && tokenOrganizationId !== activeOrganizationId) {
    return {
      code: "cloud_token_org_mismatch",
      stage: "desired_config",
      retryable: false,
      recommendedAction: "Choose the matching organization, then Repair and test",
      message: "jidai-cloud token organization does not match the active organization.",
      details: { tokenOrganizationId, activeOrganizationId },
    };
  }

  try {
    validateMcpConfig(canonicalizeCloudMcpConfig(config));
  } catch (error) {
    return {
      code: "cloud_endpoint_invalid",
      stage: "desired_config",
      retryable: false,
      recommendedAction: "Reconnect Jidai Cloud",
      message: "jidai-cloud desired config is not a valid remote MCP config.",
      details: { error: error instanceof Error ? error.message : String(error) },
    };
  }

  return null;
}

function redactedConfig(config: Record<string, unknown>): RedactedCloudMcpConfig {
  const headers = isRecord(config.headers) ? config.headers : null;
  const headerKeys = headers ? Object.keys(headers).sort() : [];
  const oauth = config.oauth === false
    ? false
    : config.oauth === true
      ? true
      : isRecord(config.oauth)
        ? "configured"
        : undefined;
  return {
    type: "remote",
    url: typeof config.url === "string" ? sanitizeDiagnosticString(config.url) : "",
    ...(typeof config.enabled === "boolean" ? { enabled: config.enabled } : {}),
    ...(oauth !== undefined ? { oauth } : {}),
    ...(typeof config.timeout === "number" ? { timeout: config.timeout } : {}),
    ...(headers
      ? {
          headers: {
            keys: headerKeys.map((key) => sanitizeDiagnosticString(key)),
            authorizationPresent: headerKeys.some((key) => key.toLowerCase() === "authorization"),
          },
        }
      : {}),
  };
}

function revisionValue(value: unknown): unknown {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean" || value === null) return value;
  if (Array.isArray(value)) return value.map((item) => revisionValue(item));
  if (!isRecord(value)) return null;
  const output: Record<string, unknown> = {};
  for (const nestedKey of Object.keys(value).sort()) {
    const nested = value[nestedKey];
    if (nested !== undefined) output[nestedKey] = revisionValue(nested);
  }
  return output;
}

const cloudMcpRevisionKey = webcrypto.subtle.generateKey(
  { name: "HMAC", hash: "SHA-256" },
  false,
  ["sign"],
);

export async function calculateCloudMcpDesiredRevision(config: Record<string, unknown>, metadata: CloudMcpDesiredMetadata): Promise<string> {
  const revisionKey = await cloudMcpRevisionKey;
  const revision = JSON.stringify(revisionValue({
    config,
    metadata: {
      token: metadata.token,
      org: metadata.org,
      connectCatalogEnabled: metadata.connectCatalogEnabled,
    },
  }));
  const tag = await webcrypto.subtle.sign("HMAC", revisionKey, new TextEncoder().encode(revision));
  return Buffer.from(tag).toString("hex");
}

async function readDesiredState(input: {
  config: ServerConfig;
  workspace: WorkspaceInfo;
  directory: string | null;
  connectCatalogEnabled?: boolean;
}): Promise<CloudMcpDesiredState> {
  const entry = await readPersistedDesiredConfig(input.config, input.workspace.id);
  if (!entry) {
    const metadata = defaultDesiredMetadata(null, input.connectCatalogEnabled ?? false);
    return { present: false, revision: null, config: null, redactedConfig: null, metadata };
  }
  const config = canonicalizeCloudMcpConfig(entry);
  const storedMetadata = cloudMcpDeliveryState.latestMetadata(input.workspace, input.directory);
  const metadata = storedMetadata ?? defaultDesiredMetadata(config, input.connectCatalogEnabled ?? true);
  const validationProblem = strictCloudMcpDesiredConfigProblem(config, metadata) ?? undefined;
  const revision = await calculateCloudMcpDesiredRevision(config, metadata);
  const revisionMetadata = cloudMcpDeliveryState.metadata(input.workspace, input.directory, revision) ?? metadata;
  return {
    present: true,
    revision,
    config,
    redactedConfig: redactedConfig(config),
    metadata: revisionMetadata,
    ...(validationProblem ? { validationProblem } : {}),
  };
}

async function readPersistedDesiredConfig(
  config: ServerConfig,
  workspaceId: string,
): Promise<Record<string, unknown> | undefined> {
  const globalEntry = runtimeMcpMap(await readGlobalRuntimeEngineConfig(config))[JIDAI_CLOUD_MCP_NAME];
  if (globalEntry) return globalEntry;
  return runtimeMcpMap(await readRuntimeEngineConfig(config, workspaceId))[JIDAI_CLOUD_MCP_NAME];
}

export async function migrateJidaiCloudMcpRuntimeConfig(
  config: ServerConfig,
): Promise<{ config: Record<string, unknown> | null; changed: boolean }> {
  const rows = await listRuntimeEngineConfigRows(config);
  const globalRow = rows.find((row) => row.workspaceId === ENGINE_GLOBAL_RUNTIME_CONFIG_ID);
  const globalEntry = globalRow
    ? runtimeMcpMap(globalRow.value)[JIDAI_CLOUD_MCP_NAME]
    : undefined;
  const legacyCandidates: Array<{ config: Record<string, unknown>; updatedAt: number; workspaceId: string }> = [];
  for (const row of rows) {
    if (row.workspaceId === ENGINE_GLOBAL_RUNTIME_CONFIG_ID) continue;
    const entry = runtimeMcpMap(row.value)[JIDAI_CLOUD_MCP_NAME];
    if (!entry || !isRecord(entry)) continue;
    const normalized = canonicalizeCloudMcpConfig(entry);
    const metadata = defaultDesiredMetadata(normalized, true);
    if (strictCloudMcpDesiredConfigProblem(normalized, metadata)) continue;
    const url = typeof normalized.url === "string" ? normalized.url : "";
    if (!await isTrustedCloudMcpEndpointForGlobalPersist(url)) continue;
    legacyCandidates.push({ config: normalized, updatedAt: row.updatedAt, workspaceId: row.workspaceId });
  }
  const newestValidLegacy = legacyCandidates
    .sort((left, right) => right.updatedAt - left.updatedAt || left.workspaceId.localeCompare(right.workspaceId))[0];
  const selected = globalEntry ?? newestValidLegacy?.config;
  if (!selected || config.readOnly) return { config: selected ?? null, changed: false };

  let changed = false;
  if (!globalEntry) {
    const result = await writeGlobalRuntimeEngineConfig(config, (current) => ({
      ...current,
      mcp: { ...runtimeMcpMap(current), [JIDAI_CLOUD_MCP_NAME]: selected },
    }));
    changed = result.changed;
  }
  for (const row of rows) {
    if (
      row.workspaceId === ENGINE_GLOBAL_RUNTIME_CONFIG_ID
      || !Object.hasOwn(runtimeMcpMap(row.value), JIDAI_CLOUD_MCP_NAME)
    ) continue;
    const result = await writeRuntimeEngineConfig(config, row.workspaceId, (current) => ({
      ...current,
      mcp: Object.fromEntries(Object.entries(runtimeMcpMap(current))
        .filter(([name]) => name !== JIDAI_CLOUD_MCP_NAME)),
    }));
    changed = result.changed || changed;
  }
  return { config: selected, changed };
}

function locationParams(directory: string | null): { directory?: string } {
  return directory ? { directory } : {};
}

function expectedTools(): string[] {
  return [...JIDAI_CLOUD_EXPECTED_TOOLS];
}

function expectedDirectToolNames(): string[] {
  return [...JIDAI_CLOUD_DIRECT_TOOL_NAMES];
}

function prefixedCloudToolId(name: string): string {
  return `${JIDAI_CLOUD_MCP_NAME}_${name}`;
}

function expectedCanaries(): string[] {
  return [...JIDAI_CLOUD_PLUGIN_CANARIES];
}

function splitPresentMissing(ids: string[], expected: string[]): ToolSnapshot {
  return {
    expected,
    present: expected.filter((id) => ids.includes(id)),
    missing: expected.filter((id) => !ids.includes(id)),
  };
}

function failure(input: {
  code: CloudMcpFailureCode;
  stage: CloudMcpFailureStage;
  retryable: boolean;
  recommendedAction: string;
  message: string;
  aliases?: string[];
  details?: unknown;
}): CloudMcpFailure {
  const ids = extractDiagnosticIds(input.details);
  return {
    code: input.code,
    stage: input.stage,
    retryable: input.retryable,
    recommendedAction: input.recommendedAction,
    message: input.message,
    ...(input.aliases?.length ? { aliases: input.aliases.map(sanitizeDiagnosticString) } : {}),
    ...(ids.requestId ? { requestId: ids.requestId } : {}),
    ...(ids.referenceId ? { referenceId: ids.referenceId } : {}),
    ...(input.details !== undefined ? { details: sanitizeDiagnosticValue(input.details) } : {}),
  };
}

function failureFromValidationProblem(problem: CloudMcpValidationProblem): CloudMcpFailure {
  return failure(problem);
}

function extractDiagnosticIds(value: unknown): { requestId?: string; referenceId?: string } {
  const found: { requestId?: string; referenceId?: string } = {};
  const visit = (nested: unknown): void => {
    if (typeof nested === "string") {
      const requestMatch = nested.match(/(?:x-request-id|request[_ -]?id)[=: ]+([A-Za-z0-9._:-]+)/i);
      const referenceMatch = nested.match(/(?:reference[_ -]?id)[=: ]+([A-Za-z0-9._:-]+)/i);
      if (requestMatch?.[1] && !found.requestId) found.requestId = sanitizeDiagnosticString(requestMatch[1]);
      if (referenceMatch?.[1] && !found.referenceId) found.referenceId = sanitizeDiagnosticString(referenceMatch[1]);
      return;
    }
    if (Array.isArray(nested)) {
      for (const item of nested) visit(item);
      return;
    }
    if (!isRecord(nested)) return;
    for (const [key, item] of Object.entries(nested)) {
      const normalized = key.toLowerCase().replace(/[-_]/g, "");
      if ((normalized === "requestid" || normalized === "xrequestid") && typeof item === "string" && !found.requestId) {
        found.requestId = sanitizeDiagnosticString(item);
      }
      if (normalized === "referenceid" && typeof item === "string" && !found.referenceId) {
        found.referenceId = sanitizeDiagnosticString(item);
      }
      visit(item);
    }
  };
  visit(value);
  return found;
}

function engineRequestFailure(stage: CloudMcpFailureStage, path: string, response: Response, error: unknown): CloudMcpFailure {
  if (stage === "engine_delivery") {
    return failure({
      code: response.status >= 500 ? "engine_down" : "engine_mcp_sync_failed",
      stage,
      retryable: response.status >= 500,
      recommendedAction: response.status >= 500 ? "Restart the engine or retry when the engine is reachable" : "Check engine MCP status support",
      message: "Engine request failed while checking MCP status.",
      aliases: response.status >= 500 ? ["engine_no_answer"] : ["cloud_connection_failed"],
      details: { path, status: response.status, error },
    });
  }
  if (stage === "tool_registration" && (response.status === 404 || response.status === 405)) {
    return failure({
      code: "engine_tool_ids_unsupported",
      stage,
      retryable: false,
      recommendedAction: "Update Jidai",
      message: "The engine does not support listing tool IDs.",
      details: { path, status: response.status, error },
    });
  }
  return failure({
    code: stage === "provider_projection" ? "provider_tool_projection_missing" : "engine_tool_ids_unavailable",
    stage,
    retryable: response.status >= 500,
    recommendedAction: response.status >= 500 ? "Retry after the engine is healthy" : "Update Jidai",
    message: "Engine request failed while checking jidai-cloud MCP readiness.",
    aliases: stage === "provider_projection" ? ["provider_projection_unavailable"] : undefined,
    details: { path, status: response.status, error },
  });
}

function thrownEngineFailure(stage: CloudMcpFailureStage, path: string, error: unknown): CloudMcpFailure {
  return failure({
    code: "engine_down",
    stage,
    retryable: true,
    recommendedAction: "Restart the engine or retry when the engine is reachable",
    message: "The engine is not reachable.",
    aliases: ["engine_no_answer"],
    details: { path, error: error instanceof Error ? error.message : String(error) },
  });
}

async function withEngineProbeTimeout<T>(task: () => Promise<T>): Promise<T> {
  return await new Promise<T>((resolve, reject) => {
    const timeoutMs = engineProbeTimeoutMs();
    const handle = setTimeout(() => {
      reject(new Error(`Engine health probe timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    task()
      .then(resolve, reject)
      .finally(() => clearTimeout(handle));
  });
}

async function withCloudEndpointProbeTimeout(task: (signal: AbortSignal) => Promise<Response>): Promise<Response> {
  const controller = new AbortController();
  const timeoutMs = engineProbeTimeoutMs();
  const handle = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await task(controller.signal);
  } finally {
    clearTimeout(handle);
  }
}

function parseJsonOrText(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return sanitizeDiagnosticString(raw);
  }
}

function parseSsePayload(raw: string): unknown {
  const frames: string[] = [];
  let dataLines: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (line.trim() === "") {
      if (dataLines.length) frames.push(dataLines.join("\n"));
      dataLines = [];
      continue;
    }
    if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
  }
  if (dataLines.length) frames.push(dataLines.join("\n"));
  for (const frame of frames) {
    const parsed = parseJsonOrText(frame);
    if (isRecord(parsed) && (parsed.result !== undefined || parsed.error !== undefined || parsed.id !== undefined)) return parsed;
  }
  return frames[0] ? parseJsonOrText(frames[0]) : null;
}

async function readMcpJsonRpcPayload(response: Response): Promise<unknown> {
  const raw = await response.text();
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (contentType.includes("text/event-stream") || raw.split(/\r?\n/).some((line) => line.startsWith("data:"))) {
    return parseSsePayload(raw);
  }
  return raw.trim() ? parseJsonOrText(raw) : null;
}

function jsonRpcRecord(payload: unknown): Record<string, unknown> | null {
  if (isRecord(payload)) return payload;
  if (!Array.isArray(payload)) return null;
  for (const item of payload) {
    if (isRecord(item) && (item.result !== undefined || item.error !== undefined)) return item;
  }
  return null;
}

function toolNamesFromMcpPayload(payload: unknown): { names?: string[]; error?: unknown } {
  const record = jsonRpcRecord(payload);
  if (!record) return { error: { message: "MCP tools/list response was not a JSON-RPC object", payload } };
  if (record.error !== undefined) return { error: record.error };
  const result = isRecord(record.result) ? record.result : null;
  if (!result || !Array.isArray(result.tools)) return { error: { message: "MCP tools/list result did not include a tools array", payload: record } };
  const names: string[] = [];
  for (const tool of result.tools) {
    if (isRecord(tool) && typeof tool.name === "string") names.push(tool.name);
  }
  return { names };
}

function directCloudToolsFailure(input: {
  message: string;
  retryable: boolean;
  details?: unknown;
}): CloudMcpFailure {
  return failure({
    code: "cloud_tools_missing",
    stage: "tool_registration",
    retryable: input.retryable,
    recommendedAction: "Reconnect Jidai Cloud or contact Jidai support",
    message: input.message,
    details: input.details,
  });
}

function directCloudAuthFailure(response: Response, payload: unknown, endpoint: string): CloudMcpFailure | null {
  if (response.status === 401) {
    return failure({
      code: "invalid_mcp_token",
      stage: "transport_auth",
      retryable: false,
      recommendedAction: "Reconnect Jidai Cloud",
      message: "The Jidai Cloud MCP endpoint rejected the persisted Authorization header.",
      aliases: ["jidai_cloud_auth_invalid"],
      details: { endpoint, status: response.status, response: payload },
    });
  }
  if (response.status === 403) {
    return failure({
      code: "wrong_mcp_resource",
      stage: "transport_auth",
      retryable: false,
      recommendedAction: "Check organization policy and resource access",
      message: "The Jidai Cloud MCP endpoint denied access to this resource.",
      aliases: ["jidai_cloud_resource_forbidden"],
      details: { endpoint, status: response.status, response: payload },
    });
  }
  return null;
}

async function mcpJsonRpcPost(input: {
  url: string;
  headers: Record<string, string>;
  body: unknown;
}): Promise<{ response: Response; payload: unknown }> {
  const response = await withCloudEndpointProbeTimeout((signal) => externalFetch(input.url, {
    method: "POST",
    headers: input.headers,
    body: JSON.stringify(input.body),
    signal,
  }));
  return { response, payload: await readMcpJsonRpcPayload(response) };
}

function directToolsFromNames(names: string[]): DirectCloudToolsSnapshot {
  const split = splitPresentMissing(names, expectedDirectToolNames());
  const failureResult = split.missing.length
    ? directCloudToolsFailure({
        retryable: false,
        message: "The Jidai Cloud MCP endpoint tools/list is missing required unprefixed tools.",
        details: { expected: split.expected, present: split.present, missing: split.missing },
      })
    : undefined;
  return {
    checked: true,
    source: "mcp_tools_list",
    expected: split.expected,
    present: split.present,
    missing: split.missing,
    ...(failureResult ? { failure: failureResult } : {}),
  };
}

function directToolsNotChecked(): DirectCloudToolsSnapshot {
  return {
    checked: false,
    source: "mcp_tools_list",
    expected: expectedDirectToolNames(),
    present: [],
    missing: [],
  };
}

function toolsFromDirectCloudTools(directTools: DirectCloudToolsSnapshot): ToolSnapshot {
  if (!directTools.checked) return { expected: expectedTools(), present: [], missing: [] };
  if (directTools.missing.length === 0) {
    return splitPresentMissing(directTools.present.map(prefixedCloudToolId), expectedTools());
  }
  return splitPresentMissing([], expectedTools());
}

function toolsFromEngineAttestation(): ToolSnapshot {
  const expected = expectedTools();
  return { expected, present: [...expected], missing: [] };
}

function describeTransportError(error: unknown): Record<string, unknown> {
  const chain: Array<Record<string, unknown>> = [];
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current !== undefined && current !== null; depth += 1) {
    if (!(current instanceof Error)) {
      chain.push({ message: sanitizeDiagnosticString(String(current)) });
      break;
    }
    const entry: Record<string, unknown> = { message: sanitizeDiagnosticString(current.message) };
    if (current.name && current.name !== "Error") entry.name = sanitizeDiagnosticString(current.name);
    const withCode = current as Error & { code?: unknown; errno?: unknown; syscall?: unknown };
    if (typeof withCode.code === "string") entry.code = sanitizeDiagnosticString(withCode.code);
    if (typeof withCode.errno === "number") entry.errno = withCode.errno;
    if (typeof withCode.syscall === "string") entry.syscall = sanitizeDiagnosticString(withCode.syscall);
    chain.push(entry);
    current = current.cause;
  }
  const first = chain[0] ?? { message: "unknown transport error" };
  return { ...first, ...(chain.length > 1 ? { causes: chain.slice(1) } : {}) };
}

export function cloudMcpProbeHeaders(authorization: string): Record<string, string> {
  return withCloudCodingWorkerProof({
    accept: "application/json, text/event-stream",
    authorization,
    "content-type": "application/json",
  });
}

async function readDirectCloudTools(config: Record<string, unknown>): Promise<DirectCloudToolsSnapshot> {
  const url = readString(config.url);
  const authorization = authorizationHeader(config);
  const endpoint = url ? sanitizeDiagnosticString(url) : null;
  const startedAtMs = Date.now();
  const steps: CloudMcpProbeStep[] = [];
  let protocolVersionSeen: string | null = null;
  let serverInfo: CloudMcpProbeTrace["serverInfo"] = null;
  const trace = (): CloudMcpProbeTrace => ({
    endpoint,
    startedAt: new Date(startedAtMs).toISOString(),
    latencyMs: Date.now() - startedAtMs,
    protocolVersion: protocolVersionSeen,
    serverInfo,
    steps,
  });
  const timed = async <T>(input: {
    step: CloudMcpProbeStepName;
    task: () => Promise<T>;
    httpStatus?: (value: T) => number;
    ok?: (value: T) => boolean;
  }): Promise<T> => {
    const stepStarted = Date.now();
    try {
      const value = await input.task();
      const httpStatus = input.httpStatus?.(value);
      steps.push({
        step: input.step,
        ok: input.ok ? input.ok(value) : true,
        ...(httpStatus !== undefined ? { httpStatus } : {}),
        latencyMs: Date.now() - stepStarted,
      });
      return value;
    } catch (error) {
      steps.push({ step: input.step, ok: false, latencyMs: Date.now() - stepStarted, error: describeTransportError(error) });
      throw error;
    }
  };
  if (!url || !authorization) {
    const failureResult = directCloudToolsFailure({
      retryable: false,
      message: "The persisted Jidai Cloud MCP config cannot be used for direct tools/list verification.",
      details: { endpoint, authorizationPresent: Boolean(authorization) },
    });
    return { ...directToolsNotChecked(), checked: true, missing: expectedDirectToolNames(), trace: trace(), error: failureResult.details, failure: failureResult };
  }

  const baseHeaders = cloudMcpProbeHeaders(authorization);
  try {
    const initialized = await timed({
      step: "initialize",
      task: () => mcpJsonRpcPost({
        url,
        headers: baseHeaders,
        body: {
          id: 1,
          jsonrpc: "2.0",
          method: "initialize",
          params: {
            capabilities: {},
            clientInfo: { name: "jidai-server-cloud-mcp-health", version: "1.0.0" },
            protocolVersion: "2025-06-18",
          },
        },
      }),
      httpStatus: (value) => value.response.status,
      ok: (value) => value.response.ok,
    });
    if (!initialized.response.ok) {
      const authFailure = directCloudAuthFailure(initialized.response, initialized.payload, endpoint ?? "unknown");
      const failureResult = authFailure ?? directCloudToolsFailure({
        retryable: initialized.response.status >= 500,
        message: "The Jidai Cloud MCP endpoint initialize request failed during direct verification.",
        details: { endpoint, status: initialized.response.status, response: initialized.payload },
      });
      return { ...directToolsNotChecked(), checked: true, missing: expectedDirectToolNames(), trace: trace(), error: failureResult.details, failure: failureResult };
    }

    const initRecord = jsonRpcRecord(initialized.payload);
    const initResult = initRecord && isRecord(initRecord.result) ? initRecord.result : null;
    const serverInfoRecord = initResult && isRecord(initResult.serverInfo) ? initResult.serverInfo : null;
    if (serverInfoRecord) {
      serverInfo = {
        name: typeof serverInfoRecord.name === "string" ? sanitizeDiagnosticString(serverInfoRecord.name) : null,
        version: typeof serverInfoRecord.version === "string" ? sanitizeDiagnosticString(serverInfoRecord.version) : null,
      };
    }

    const sessionId = initialized.response.headers.get("mcp-session-id");
    const protocolVersion = initialized.response.headers.get("mcp-protocol-version");
    protocolVersionSeen = protocolVersion
      ?? (initResult && typeof initResult.protocolVersion === "string" ? sanitizeDiagnosticString(initResult.protocolVersion) : null);
    const sessionHeaders: Record<string, string> = {
      ...baseHeaders,
      ...(sessionId ? { "mcp-session-id": sessionId } : {}),
      ...(protocolVersion ? { "mcp-protocol-version": protocolVersion } : {}),
    };
    await timed({
      step: "initialized_notice",
      task: () => withCloudEndpointProbeTimeout((signal) => externalFetch(url, {
        method: "POST",
        headers: sessionHeaders,
        body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized", params: {} }),
        signal,
      })),
      httpStatus: (value) => value.status,
      ok: (value) => value.ok,
    });
    const listed = await timed({
      step: "tools_list",
      task: () => mcpJsonRpcPost({
        url,
        headers: sessionHeaders,
        body: { id: 2, jsonrpc: "2.0", method: "tools/list", params: {} },
      }),
      httpStatus: (value) => value.response.status,
      ok: (value) => value.response.ok,
    });
    if (!listed.response.ok) {
      const authFailure = directCloudAuthFailure(listed.response, listed.payload, endpoint ?? "unknown");
      const failureResult = authFailure ?? directCloudToolsFailure({
        retryable: listed.response.status >= 500,
        message: "The Jidai Cloud MCP endpoint tools/list request failed during direct verification.",
        details: { endpoint, status: listed.response.status, response: listed.payload },
      });
      return { ...directToolsNotChecked(), checked: true, missing: expectedDirectToolNames(), trace: trace(), error: failureResult.details, failure: failureResult };
    }
    const toolNames = toolNamesFromMcpPayload(listed.payload);
    if (!toolNames.names) {
      const failureResult = directCloudToolsFailure({
        retryable: false,
        message: "The Jidai Cloud MCP endpoint tools/list response could not be parsed.",
        details: { endpoint, error: toolNames.error },
      });
      return { ...directToolsNotChecked(), checked: true, missing: expectedDirectToolNames(), trace: trace(), error: failureResult.details, failure: failureResult };
    }
    return { ...directToolsFromNames(toolNames.names), trace: trace() };
  } catch (error) {
    const failureResult = failure({
      code: "probe_unreachable",
      stage: "tool_registration",
      retryable: true,
      recommendedAction: "Check this machine's network path (proxy/TLS trust) to the Cloud MCP endpoint. The engine's own MCP connection is authoritative.",
      message: "The Jidai server could not reach the Cloud MCP endpoint for direct verification (transport error before any HTTP response). This does not indicate missing tools.",
      details: { endpoint, error: error instanceof Error ? error.message : String(error), transport: describeTransportError(error) },
    });
    return { ...directToolsNotChecked(), checked: false, missing: [], trace: trace(), error: failureResult.details, failure: failureResult };
  }
}

function successfulDirectCloudToolsProbe(value: DirectCloudToolsSnapshot): boolean {
  return value.checked
    && value.failure === undefined
    && value.missing.length === 0
    && value.trace !== undefined
    && value.trace.steps.length > 0
    && value.trace.steps.every((step) => step.ok);
}

function directCloudToolsCacheKey(input: {
  serverConfig: ServerConfig;
  workspace: WorkspaceInfo;
  directory: string | null;
  desiredRevision: string;
}): string {
  return hashString(JSON.stringify({
    configPath: input.serverConfig.configPath,
    serverStartedAt: input.serverConfig.startedAt,
    workspaceId: input.workspace.id,
    directory: input.directory,
    desiredRevision: input.desiredRevision,
  }));
}

function readCachedDirectCloudTools(key: string): DirectCloudToolsSnapshot | null {
  const cached = directCloudToolsProbeCache.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    directCloudToolsProbeCache.delete(key);
    return null;
  }
  return cached.value;
}

function writeCachedDirectCloudTools(key: string, value: DirectCloudToolsSnapshot): void {
  if (!successfulDirectCloudToolsProbe(value)) return;
  directCloudToolsProbeCache.delete(key);
  directCloudToolsProbeCache.set(key, { value, expiresAt: Date.now() + DIRECT_CLOUD_TOOLS_CACHE_TTL_MS });
  while (directCloudToolsProbeCache.size > DIRECT_CLOUD_TOOLS_CACHE_MAX_ENTRIES) {
    const oldest = directCloudToolsProbeCache.keys().next().value;
    if (oldest === undefined) break;
    directCloudToolsProbeCache.delete(oldest);
  }
}

async function readDirectCloudToolsSingleFlight(input: {
  serverConfig: ServerConfig;
  workspace: WorkspaceInfo;
  directory: string | null;
  desiredConfig: Record<string, unknown>;
  desiredRevision: string;
  bypassCache?: boolean;
}): Promise<DirectCloudToolsSnapshot> {
  const key = directCloudToolsCacheKey(input);
  if (input.bypassCache) {
    directCloudToolsProbeCache.delete(key);
  } else {
    const cached = readCachedDirectCloudTools(key);
    if (cached) return cached;
  }
  const active = directCloudToolsProbeFlights.get(key);
  if (!input.bypassCache && active) return active;

  const value = readDirectCloudTools(input.desiredConfig)
    .then((result) => {
      writeCachedDirectCloudTools(key, result);
      return result;
    })
    .finally(() => {
      if (directCloudToolsProbeFlights.get(key) === value) directCloudToolsProbeFlights.delete(key);
    });
  directCloudToolsProbeFlights.set(key, value);
  return value;
}

async function readMcpStatus(
  engine: WorkspaceEngineClient | undefined,
  directory: string | null,
  nativeEngine?: CloudMcpNativeEngine,
): Promise<{ data?: Record<string, McpStatus>; failure?: CloudMcpFailure }> {
  try {
    if (nativeEngine) {
      const payload = await nativeEngine.request("/api/mcp", directory);
      if (!isRecord(payload) || !Array.isArray(payload.data)) throw new Error("Invalid native MCP catalog");
      const data: Record<string, McpStatus> = {};
      for (const entry of payload.data) {
        if (!isRecord(entry) || typeof entry.name !== "string" || !isRecord(entry.status)) throw new Error("Invalid native MCP status");
        const status = entry.status.status;
        if (entry.name === JIDAI_CLOUD_MCP_NAME && status === "pending") {
          return { failure: failure({ code: "cloud_connection_failed", stage: "engine_delivery", retryable: true,
            recommendedAction: "Wait for Jidai Connect to finish connecting", message: "The engine is still connecting to Jidai Connect." }) };
        }
        if (status === "connected" || status === "disabled" || status === "needs_auth") data[entry.name] = { status };
        else if (status === "failed" || status === "needs_client_registration") data[entry.name] = { status, error: typeof entry.status.error === "string" ? entry.status.error : "MCP connection failed" };
        else data[entry.name] = { status: "failed", error: status === "pending" ? "MCP connection is still starting. Retry shortly." : "Unknown native MCP status" };
      }
      return { data };
    }
    const result = await withEngineProbeTimeout(() => legacyClient(engine).mcp.status(locationParams(directory)));
    if (result.data) return { data: result.data };
    return { failure: engineRequestFailure("engine_delivery", "/mcp", result.response, result.error) };
  } catch (error) {
    return { failure: thrownEngineFailure("engine_delivery", nativeEngine ? "/api/mcp" : "/mcp", error) };
  }
}

async function readToolIds(
  engine: WorkspaceEngineClient,
  directory: string | null,
): Promise<{ data?: ToolIds; failure?: CloudMcpFailure }> {
  try {
    const result = await withEngineProbeTimeout(() => engine.tool.ids(locationParams(directory)));
    if (result.data) return { data: result.data };
    return { failure: engineRequestFailure("tool_registration", "/experimental/tool/ids", result.response, result.error) };
  } catch (error) {
    return { failure: thrownEngineFailure("tool_registration", "/experimental/tool/ids", error) };
  }
}

async function readProviderProjection(input: {
  engine: WorkspaceEngineClient;
  directory: string | null;
  providerModel: CloudMcpProviderModelContext;
  experimentalToolIdsIncludeMcpTools: boolean | null;
}): Promise<ProviderProjectionSnapshot> {
  void input.experimentalToolIdsIncludeMcpTools;
  let experimentalSplit: ToolSnapshot | null = null;
  let experimentalError: unknown;
  try {
    const result = await withEngineProbeTimeout(() => input.engine.tool.list({
      ...locationParams(input.directory),
      provider: input.providerModel.provider,
      model: input.providerModel.model,
    }));
    if (!result.data) {
      experimentalError = engineRequestFailure("provider_projection", "/experimental/tool", result.response, result.error).details;
    } else {
      experimentalSplit = splitPresentMissing(toolListIds(result.data), expectedTools());
      if (experimentalSplit.missing.length === 0) {
        return {
          checked: true,
          provider: input.providerModel.provider,
          model: input.providerModel.model,
          source: "experimental_tool",
          present: experimentalSplit.present,
          missing: experimentalSplit.missing,
        };
      }
    }
  } catch (error) {
    experimentalError = thrownEngineFailure("provider_projection", "/experimental/tool", error).details;
  }

  return readProviderCapability({
    engine: input.engine,
    directory: input.directory,
    providerModel: input.providerModel,
    experimentalSplit,
    experimentalError,
  });
}

async function readProviderCapability(input: {
  engine?: WorkspaceEngineClient;
  directory: string | null;
  providerModel: CloudMcpProviderModelContext;
  experimentalSplit: ToolSnapshot | null;
  experimentalError: unknown;
  nativeEngine?: CloudMcpNativeEngine;
}): Promise<ProviderProjectionSnapshot> {
  try {
    if (input.nativeEngine) {
      const payload = await input.nativeEngine.request("/api/model", input.directory);
      if (!isRecord(payload) || !Array.isArray(payload.data)) throw new Error("Invalid native model catalog");
      const model = payload.data.find((item) => isRecord(item) && item.providerID === input.providerModel.provider && item.id === input.providerModel.model);
      const toolCalling = isRecord(model) && isRecord(model.capabilities) ? model.capabilities.tools === true : false;
      return {
        checked: true, ...input.providerModel, source: "provider_capability", modelExists: Boolean(model), toolCalling,
        present: [], missing: expectedTools(),
        limitation: "Using the active engine model catalog's native tool capability; v1 plugin canaries and experimental tool lists do not apply.",
        ...(!toolCalling ? { failure: failure({
          code: "provider_tool_projection_missing", stage: "provider_projection", retryable: false,
          recommendedAction: "Choose a model that can use Jidai Cloud tools",
          message: model ? "The selected provider/model does not support tool calling." : "The selected provider/model was not found in the active engine model catalog.",
          details: { ...input.providerModel, source: "native_v2_model", modelExists: Boolean(model), toolCalling },
        }) } : {}),
      };
    }
    const result = await withEngineProbeTimeout(() => legacyClient(input.engine).provider.list(locationParams(input.directory)));
    if (!result.data) {
      const projectionFailure = engineRequestFailure("provider_projection", "/provider", result.response, result.error);
      return {
        checked: true,
        provider: input.providerModel.provider,
        model: input.providerModel.model,
        source: "provider_capability",
        limitation: "Experimental engine tool projection did not enumerate MCP tools; provider catalog capability could not be read.",
        present: input.experimentalSplit?.present ?? [],
        missing: input.experimentalSplit?.missing ?? expectedTools(),
        error: projectionFailure.details,
        failure: projectionFailure,
      };
    }

    const provider = result.data.all.find((item) => item.id === input.providerModel.provider);
    const model = provider?.models[input.providerModel.model];
    const modelExists = Boolean(model);
    const toolCalling = model ? model.capabilities.toolcall === true : null;
    const limitation = "Engine experimental tool APIs do not enumerate MCP tools on this engine; using provider/model tool-call capability from /provider.";
    const projectionFailure = toolCalling
      ? undefined
      : failure({
          code: "provider_tool_projection_missing",
          stage: "provider_projection",
          retryable: false,
          recommendedAction: "Choose a model that can use Jidai Cloud tools",
          message: modelExists ? "The selected provider/model does not support tool calling." : "The selected provider/model was not found in engine provider catalog.",
          aliases: ["provider_projection_missing"],
          details: {
            provider: input.providerModel.provider,
            model: input.providerModel.model,
            source: "provider_capability",
            modelExists,
            toolCalling,
          },
        });
    return {
      checked: true,
      provider: input.providerModel.provider,
      model: input.providerModel.model,
      source: "provider_capability",
      limitation,
      modelExists,
      toolCalling,
      present: input.experimentalSplit?.present ?? [],
      missing: input.experimentalSplit?.missing ?? expectedTools(),
      ...(input.experimentalError ? { error: input.experimentalError } : {}),
      ...(projectionFailure ? { failure: projectionFailure } : {}),
    };
  } catch (error) {
    const projectionFailure = thrownEngineFailure("provider_projection", input.nativeEngine ? "/api/model" : "/provider", error);
    return {
      checked: true,
      provider: input.providerModel.provider,
      model: input.providerModel.model,
      source: "provider_capability",
      limitation: "Experimental engine tool projection did not enumerate MCP tools; provider catalog capability could not be read.",
      present: input.experimentalSplit?.present ?? [],
      missing: input.experimentalSplit?.missing ?? expectedTools(),
      error: projectionFailure.details,
      failure: projectionFailure,
    };
  }
}

function toolListIds(list: ToolList): string[] {
  return list.map((tool) => tool.id).filter((id) => typeof id === "string");
}

function statusFailure(status: McpStatus | undefined): CloudMcpFailure {
  if (!status) {
    return failure({
      code: "cloud_mcp_missing",
      stage: "engine_delivery",
      retryable: true,
      recommendedAction: "Run reconcile to register jidai-cloud with the engine",
      message: "The engine does not report a jidai-cloud MCP status.",
      aliases: ["cloud_status_missing"],
    });
  }
  if (status.status === "disabled") {
    return failure({
      code: "cloud_mcp_disabled",
      stage: "engine_delivery",
      retryable: false,
      recommendedAction: "Enable the jidai-cloud MCP entry",
      message: "jidai-cloud MCP is disabled.",
      aliases: ["cloud_disabled"],
    });
  }
  if (status.status === "needs_auth") {
    return failure({
      code: "cloud_mcp_needs_auth",
      stage: "transport_auth",
      retryable: false,
      recommendedAction: "Reconnect Jidai Cloud",
      message: "jidai-cloud MCP needs authentication.",
      aliases: ["jidai_cloud_auth_required"],
    });
  }
  if (status.status === "needs_client_registration") {
    return failure({
      code: "engine_mcp_sync_failed",
      stage: "engine_delivery",
      retryable: false,
      recommendedAction: "Reconnect Jidai Cloud or update Jidai",
      message: "jidai-cloud MCP needs OAuth client registration.",
      aliases: ["jidai_cloud_client_registration_required"],
      details: { error: status.error },
    });
  }
  if (status.status === "failed") {
    return inferFailedStatus(status.error);
  }
  return failure({
    code: "engine_mcp_sync_failed",
    stage: "engine_delivery",
    retryable: true,
    recommendedAction: "Retry reconcile",
    message: "jidai-cloud MCP is not connected.",
    aliases: ["cloud_connection_failed"],
  });
}

function inferFailedStatus(error: string): CloudMcpFailure {
  const lower = error.toLowerCase();
  const certTransport =
    lower.includes("certificat") ||
    lower.includes("cert_") ||
    lower.includes("tls") ||
    lower.includes("ssl") ||
    lower.includes("self signed") ||
    lower.includes("self-signed");
  if (!certTransport && lower.includes("expired")) {
    return failure({ code: "invalid_mcp_token", stage: "transport_auth", retryable: false, recommendedAction: "Reconnect Jidai Cloud", message: "jidai-cloud token is expired.", aliases: ["jidai_cloud_token_expired"], details: { error } });
  }
  if (!certTransport && (lower.includes("missing_mcp_token") || lower.includes("missing mcp token") || lower.includes("provide a bearer token"))) {
    return failure({ code: "missing_mcp_token", stage: "transport_auth", retryable: false, recommendedAction: "Refresh Jidai Cloud authentication", message: "jidai-cloud token is missing.", aliases: ["jidai_cloud_auth_required"], details: { error } });
  }
  if (!certTransport && (lower.includes("invalid_token") || lower.includes("unauthorized") || lower.includes("401") || lower.includes("auth"))) {
    return failure({ code: "invalid_mcp_token", stage: "transport_auth", retryable: false, recommendedAction: "Reconnect Jidai Cloud", message: "jidai-cloud authentication failed.", aliases: ["jidai_cloud_auth_invalid"], details: { error } });
  }
  if (!certTransport && (lower.includes("invalid_grant") || lower.includes("session") || lower.includes("revoked"))) {
    return failure({ code: "mcp_session_revoked", stage: "transport_auth", retryable: false, recommendedAction: "Reconnect Jidai Cloud", message: "jidai-cloud session was revoked.", details: { error } });
  }
  if (lower.includes("membership") || lower.includes("member")) {
    return failure({ code: "mcp_membership_revoked", stage: "transport_auth", retryable: false, recommendedAction: "Ask an organization admin to grant access", message: "Jidai Cloud membership is required.", aliases: ["jidai_cloud_membership_required"], details: { error } });
  }
  if (lower.includes("insufficient_scope") || lower.includes("scope")) {
    return failure({ code: "insufficient_mcp_scope", stage: "transport_auth", retryable: false, recommendedAction: "Reconnect Jidai Cloud with the required scopes", message: "jidai-cloud token is missing required scopes.", aliases: ["jidai_cloud_scope_missing"], details: { error } });
  }
  if (lower.includes("forbidden") || lower.includes("403") || lower.includes("policy")) {
    return failure({ code: "wrong_mcp_resource", stage: "transport_auth", retryable: false, recommendedAction: "Check organization policy and resource access", message: "Jidai Cloud denied access to this resource.", aliases: ["jidai_cloud_resource_forbidden"], details: { error } });
  }
  if (lower.includes("not found") || lower.includes("404") || lower.includes("resource")) {
    return failure({ code: "wrong_mcp_resource", stage: "transport_auth", retryable: false, recommendedAction: "Reconnect Jidai Cloud or choose an accessible organization", message: "Jidai Cloud resource was not found.", aliases: ["jidai_cloud_resource_not_found"], details: { error } });
  }
  if (lower.includes("client registration")) {
    return failure({ code: "engine_mcp_sync_failed", stage: "engine_delivery", retryable: false, recommendedAction: "Reconnect Jidai Cloud or update Jidai", message: "jidai-cloud needs client registration.", aliases: ["jidai_cloud_client_registration_required"], details: { error } });
  }
  return failure({
    code: "engine_mcp_sync_failed",
    stage: "engine_delivery",
    retryable: true,
    recommendedAction: "Retry reconcile or reconnect Jidai Cloud",
    message: "jidai-cloud MCP connection failed.",
    aliases: ["cloud_connection_failed"],
    details: { error },
  });
}

function engineStatusFromMcpStatus(status: McpStatus | undefined): CloudMcpHealth["engine"] {
  if (!status) return { status: "missing" };
  if (status.status === "failed" || status.status === "needs_client_registration") {
    return { status: status.status, error: sanitizeDiagnosticValue(status.error) };
  }
  return { status: status.status };
}

function engineInspectionNotChecked(): CloudMcpEngineInspection {
  return { checked: false };
}

function engineInspectionFromStatuses(statuses: Record<string, McpStatus>): CloudMcpEngineInspection {
  const servers = Object.entries(statuses)
    .map(([name, status]) => ({
      name: sanitizeDiagnosticString(name),
      status: status.status,
      ...(("error" in status) && typeof status.error === "string" ? { error: sanitizeDiagnosticString(status.error) } : {}),
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 50);
  return {
    checked: true,
    cloudPresent: Boolean(statuses[JIDAI_CLOUD_MCP_NAME]),
    serverCount: Object.keys(statuses).length,
    servers,
  };
}

function readVersionFromHealthPayload(payload: unknown): string | null {
  if (!isRecord(payload)) return null;
  return typeof payload.version === "string" ? sanitizeDiagnosticString(payload.version) : null;
}

async function readEngineVersion(engine: WorkspaceEngineClient): Promise<CloudMcpCompatibilitySnapshot["engine"]> {
  try {
    const result = await withEngineProbeTimeout(() => engine.global.health());
    if (result.data) {
      return { expectedVersion: null, actualVersion: readVersionFromHealthPayload(result.data), probe: "ok" };
    }
    return {
      expectedVersion: null,
      actualVersion: null,
      probe: "unavailable",
      error: sanitizeDiagnosticValue({ status: result.response?.status, error: result.error }),
    };
  } catch (error) {
    return {
      expectedVersion: null,
      actualVersion: null,
      probe: "unavailable",
      error: sanitizeDiagnosticValue(error instanceof Error ? error.message : String(error)),
    };
  }
}

async function inspectJidaiCloud(input: {
  engine?: WorkspaceEngineClient;
  nativeEngine?: CloudMcpNativeEngine;
  config: ServerConfig;
  workspace: WorkspaceInfo;
  directory: string | null;
  desiredConfig: Record<string, unknown>;
  desiredRevision: string;
  directProbeReuse?: DirectProbeReuse;
  bypassDirectProbeCache?: boolean;
  providerModel?: CloudMcpProviderModelContext;
  probe: boolean;
  refreshRegistrationFromLiveStatus?: CloudMcpLiveStatusObserver;
}): Promise<Inspection> {
  const failures: CloudMcpFailure[] = [];
  const emptyTools = splitPresentMissing([], expectedTools());
  const emptyDirectTools = directToolsNotChecked();
  const emptyCanaries = splitPresentMissing([], input.nativeEngine ? [] : expectedCanaries());
  const uncheckedExperimentalToolIds = experimentalToolIdsNotChecked();
  const uncheckedExperimentalProviderTools = experimentalProviderToolsFromProjection(providerProjectionNotChecked(input.providerModel));
  const engineVersion: CloudMcpCompatibilitySnapshot["engine"] = input.nativeEngine
    ? { expectedVersion: input.nativeEngine.version, actualVersion: null, probe: "not_checked" }
    : await readEngineVersion(legacyClient(input.engine));
  const statusResult = await readMcpStatus(input.engine, input.directory, input.nativeEngine);
  if (statusResult.failure) {
    failures.push(statusResult.failure);
    return {
      engine: { status: statusResult.failure.code === "engine_down" ? "unreachable" : "unknown", error: statusResult.failure.details },
      engineInspection: engineInspectionNotChecked(),
      tools: emptyTools,
      directTools: emptyDirectTools,
      providerProjection: providerProjectionNotChecked(input.providerModel),
      pluginCanaries: emptyCanaries,
      experimentalToolIds: uncheckedExperimentalToolIds,
      experimentalProviderTools: uncheckedExperimentalProviderTools,
      engineVersion,
      failures,
    };
  }

  const engineInspection = engineInspectionFromStatuses(statusResult.data ?? {});
  const cloudStatus = statusResult.data?.[JIDAI_CLOUD_MCP_NAME];
  if (cloudStatus && !input.nativeEngine) {
    input.refreshRegistrationFromLiveStatus?.(
      input.config,
      input.workspace,
      JIDAI_CLOUD_MCP_NAME,
      input.desiredConfig,
      cloudStatus.status,
      "error" in cloudStatus && typeof cloudStatus.error === "string" ? cloudStatus.error : null,
    );
  }
  const engine = engineStatusFromMcpStatus(cloudStatus);
  if (cloudStatus?.status !== "connected") {
    failures.push(statusFailure(cloudStatus));
    return {
      engine,
      engineInspection,
      tools: emptyTools,
      directTools: emptyDirectTools,
      providerProjection: providerProjectionNotChecked(input.providerModel),
      pluginCanaries: emptyCanaries,
      experimentalToolIds: uncheckedExperimentalToolIds,
      experimentalProviderTools: uncheckedExperimentalProviderTools,
      engineVersion,
      failures,
    };
  }

  const idsResult = input.nativeEngine ? { data: [] } : await readToolIds(legacyClient(input.engine), input.directory);
  if (idsResult.failure) {
    failures.push(idsResult.failure);
    return {
      engine,
      engineInspection,
      tools: emptyTools,
      directTools: emptyDirectTools,
      providerProjection: providerProjectionNotChecked(input.providerModel),
      pluginCanaries: emptyCanaries,
      experimentalToolIds: experimentalToolIdsFromFailure(idsResult.failure),
      experimentalProviderTools: uncheckedExperimentalProviderTools,
      engineVersion,
      failures,
    };
  }
  const ids = idsResult.data ?? [];
  const experimentalToolIds = input.nativeEngine ? experimentalToolIdsNotChecked() : experimentalToolIdsFromSplit(splitPresentMissing(ids, expectedTools()));
  const pluginCanaries = splitPresentMissing(ids, input.nativeEngine ? [] : expectedCanaries());
  const reusableDirectTools = input.directProbeReuse?.desiredRevision === input.desiredRevision
    && successfulDirectCloudToolsProbe(input.directProbeReuse.value)
    ? input.directProbeReuse.value
    : null;
  const cachedDirectTools = !input.probe
    ? readCachedDirectCloudTools(directCloudToolsCacheKey({
      serverConfig: input.config,
      workspace: input.workspace,
      directory: input.directory,
      desiredRevision: input.desiredRevision,
    }))
    : null;
  const directTools = input.probe
    ? reusableDirectTools ?? await readDirectCloudToolsSingleFlight({
      serverConfig: input.config,
      workspace: input.workspace,
      directory: input.directory,
      desiredConfig: input.desiredConfig,
      desiredRevision: input.desiredRevision,
      bypassCache: input.bypassDirectProbeCache,
    })
    : cachedDirectTools ?? emptyDirectTools;
  if (input.probe) {
    if (directTools.failure && directTools.failure.code !== "probe_unreachable") {
      failures.push(directTools.failure);
    }
  }
  const tools = input.probe ? toolsFromDirectCloudTools(directTools) : toolsFromEngineAttestation();

  const providerProjection = input.providerModel
    ? input.nativeEngine ? await readProviderCapability({
        engine: input.engine, directory: input.directory, providerModel: input.providerModel,
        experimentalSplit: null, experimentalError: undefined, nativeEngine: input.nativeEngine,
      }) : await readProviderProjection({
        engine: legacyClient(input.engine),
        directory: input.directory,
        providerModel: input.providerModel,
        experimentalToolIdsIncludeMcpTools: experimentalToolIds.includesMcpTools,
      })
    : providerProjectionNotChecked(input.providerModel);
  const experimentalProviderTools = experimentalProviderToolsFromProjection(providerProjection);
  if (providerProjection.failure) failures.push(providerProjection.failure);

  if (pluginCanaries.missing.length) {
    failures.push(failure({
      code: "extensions_plugin_missing",
      stage: "plugin_load",
      retryable: true,
      recommendedAction: "Reload the engine so Jidai extensions are loaded",
      message: "Jidai extension plugin canary tools are missing.",
      details: { missing: pluginCanaries.missing },
    }));
  }

  return { engine, engineInspection, tools, directTools, providerProjection, pluginCanaries, experimentalToolIds, experimentalProviderTools, engineVersion, failures };
}

function providerProjectionNotChecked(providerModel?: CloudMcpProviderModelContext): ProviderProjectionSnapshot {
  return {
    checked: false,
    ...(providerModel ? { provider: providerModel.provider, model: providerModel.model } : {}),
    present: [],
    missing: [],
  };
}

function experimentalToolIdsNotChecked(): CloudMcpExperimentalToolIdsSnapshot {
  return {
    checked: false,
    expected: expectedTools(),
    present: [],
    missing: [],
    includesMcpTools: null,
  };
}

function experimentalToolIdsFromSplit(split: ToolSnapshot): CloudMcpExperimentalToolIdsSnapshot {
  const includesMcpTools = split.missing.length === 0;
  return {
    checked: true,
    expected: split.expected,
    present: split.present,
    missing: split.missing,
    includesMcpTools,
    ...(includesMcpTools ? {} : { limitation: "This engine's /experimental/tool/ids endpoint does not enumerate MCP tools; direct MCP tools/list is authoritative for Cloud readiness." }),
  };
}

function experimentalToolIdsFromFailure(failureResult: CloudMcpFailure): CloudMcpExperimentalToolIdsSnapshot {
  return {
    checked: true,
    expected: expectedTools(),
    present: [],
    missing: expectedTools(),
    includesMcpTools: null,
    error: failureResult.details,
  };
}

function experimentalProviderToolsFromProjection(projection: ProviderProjectionSnapshot): CloudMcpExperimentalProviderToolsSnapshot {
  if (!projection.checked) {
    return {
      checked: false,
      ...(projection.provider ? { provider: projection.provider } : {}),
      ...(projection.model ? { model: projection.model } : {}),
      expected: expectedTools(),
      present: [],
      missing: [],
      includesMcpTools: null,
    };
  }
  const includesMcpTools = projection.source === "experimental_tool" && projection.missing.length === 0;
  return {
    checked: true,
    ...(projection.provider ? { provider: projection.provider } : {}),
    ...(projection.model ? { model: projection.model } : {}),
    expected: expectedTools(),
    present: projection.present,
    missing: projection.missing,
    includesMcpTools,
    ...(includesMcpTools ? {} : { limitation: projection.limitation ?? "This engine's /experimental/tool endpoint does not enumerate MCP tools for the selected provider/model." }),
    ...(projection.error ? { error: projection.error } : {}),
  };
}

function phaseFromFailure(firstFailure: CloudMcpFailure | null): CloudMcpHealthPhase {
  if (!firstFailure) return "ready";
  if (firstFailure.code === "cloud_mcp_missing" && firstFailure.stage === "engine_delivery") return "engine_missing";
  if (firstFailure.code === "cloud_mcp_missing" || firstFailure.code === "cloud_desired_missing") return "missing_desired";
  if (firstFailure.code === "cloud_endpoint_invalid" || firstFailure.code === "cloud_token_org_mismatch") return "missing_desired";
  if (firstFailure.code === "workspace_directory_ambiguous") return "workspace_ambiguous";
  if (firstFailure.code === "engine_not_set_up") return "engine_unconfigured";
  if (firstFailure.code === "engine_down" || firstFailure.code === "engine_no_answer") return "engine_unreachable";
  if (firstFailure.code === "cloud_status_missing") return "engine_missing";
  if (firstFailure.code === "cloud_mcp_disabled" || firstFailure.code === "cloud_disabled") return "engine_disabled";
  if (
    firstFailure.code === "cloud_mcp_needs_auth" ||
    firstFailure.code === "invalid_mcp_token" ||
    firstFailure.code === "mcp_session_revoked" ||
    firstFailure.code === "mcp_membership_revoked" ||
    firstFailure.code === "insufficient_mcp_scope" ||
    firstFailure.code === "wrong_mcp_resource" ||
    firstFailure.code === "jidai_cloud_auth_required" ||
    firstFailure.code === "jidai_cloud_auth_invalid" ||
    firstFailure.code === "jidai_cloud_token_expired"
  ) return "engine_needs_auth";
  if (firstFailure.code === "jidai_cloud_client_registration_required") return "engine_needs_client_registration";
  if (firstFailure.code === "engine_mcp_sync_failed" || firstFailure.code === "cloud_registration_failed") return "registration_failed";
  if (firstFailure.code === "cloud_tools_denied") return "denied_by_tools";
  if (firstFailure.code === "engine_tool_ids_unsupported") return "tool_ids_unsupported";
  if (firstFailure.code === "cloud_tools_missing") return "cloud_tools_missing";
  if (firstFailure.code === "provider_tool_projection_missing" || firstFailure.code === "provider_projection_missing" || firstFailure.code === "provider_projection_unavailable") return "provider_projection_missing";
  if (firstFailure.code === "extensions_plugin_missing") return "extensions_plugin_missing";
  return "engine_failed";
}

function firstFailureFromDenies(denies: McpToolDeny[]): CloudMcpFailure | null {
  if (!denies.length) return null;
  return failure({
    code: "cloud_tools_denied",
    stage: "prerequisites",
    retryable: false,
    recommendedAction: "Remove project/global engine tool denies for jidai-cloud tools",
    message: "Engine configuration denies one or more jidai-cloud tools.",
    details: { denies },
  });
}

function chooseFirstFailure(failures: CloudMcpFailure[]): CloudMcpFailure | null {
  return failures[0] ?? null;
}

function usableByModel(providerProjection: ProviderProjectionSnapshot, firstFailure: CloudMcpFailure | null): boolean | null {
  if (!providerProjection.checked) return null;
  if (firstFailure?.stage === "provider_projection") return false;
  if (providerProjection.source === "provider_capability") return providerProjection.modelExists === true && providerProjection.toolCalling === true;
  return providerProjection.missing.length === 0;
}

function baseUrlConfigured(config: ServerConfig, workspace: WorkspaceInfo): boolean {
  return Boolean(workspace.baseUrl?.trim() || config.engineUrl?.trim());
}

async function pluginFileHashes(): Promise<CloudMcpCompatibilitySnapshot["pluginFileHashes"]> {
  const names = ["jidai-extensions-preview", "jidai-capabilities-knowledge"];
  return Promise.all(names.map(async (name) => {
    try {
      return { name, sha256: hashString(await readFile(jidaiPluginPath(name), "utf8")) };
    } catch (error) {
      const lastError = error instanceof Error ? error.message : String(error);
      return { name, sha256: null, error: sanitizeDiagnosticString(lastError) };
    }
  }));
}

async function compatibilitySnapshot(input: {
  serverMetadata?: CloudMcpServerMetadata;
  appMetadata?: Record<string, string | number | boolean | null>;
  directory: string | null;
  inspection: Inspection;
}): Promise<CloudMcpCompatibilitySnapshot> {
  const engine = {
    ...input.inspection.engineVersion,
    expectedVersion: input.inspection.engineVersion.expectedVersion ?? input.serverMetadata?.expectedEngineVersion ?? null,
  };
  return {
    jidai: {
      serverVersion: input.serverMetadata?.serverVersion ?? null,
      app: input.appMetadata ?? null,
    },
    engine,
    pluginFileHashes: await pluginFileHashes(),
    supportedFeatures: {
      dynamicMcp: true,
      directoryScoping: input.directory !== null,
      toolIds: input.inspection.experimentalToolIds.checked && !input.inspection.failures.some((item) => item.code === "engine_tool_ids_unsupported" || item.code === "engine_tool_ids_unavailable"),
      providerToolProjection: input.inspection.providerProjection.checked && !input.inspection.failures.some((item) => item.stage === "provider_projection" && item.code !== "provider_tool_projection_missing"),
      pluginCanaries: input.inspection.pluginCanaries.expected.length > 0,
    },
    experimentalToolIds: input.inspection.experimentalToolIds,
    experimentalProviderTools: input.inspection.experimentalProviderTools,
  };
}

type ReadJidaiCloudMcpHealthInput = {
  config: ServerConfig;
  workspace: WorkspaceInfo;
  directory: string | null;
  providerModel?: CloudMcpProviderModelContext;
  serverMetadata?: CloudMcpServerMetadata;
  probe?: boolean;
  createWorkspaceEngineClient: (config: ServerConfig, workspace: WorkspaceInfo) => WorkspaceEngineClient;
  nativeEngineForWorkspace?: CloudMcpNativeEngineResolver;
  refreshRegistrationFromLiveStatus?: CloudMcpLiveStatusObserver;
};

type DirectProbeReuse = {
  desiredRevision: string;
  value: CloudMcpHealth["tools"]["direct"];
};

async function readJidaiCloudMcpHealthInternal(
  input: ReadJidaiCloudMcpHealthInput & { directProbeReuse?: DirectProbeReuse; bypassDirectProbeCache?: boolean },
): Promise<CloudMcpHealth> {
  const checkedAt = new Date().toISOString();
  const startedAtMs = Date.now();
  const desired = await readDesiredState({ config: input.config, workspace: input.workspace, directory: input.directory });
  const nativeEngine = input.nativeEngineForWorkspace?.(input.workspace);
  const engineConfigured = Boolean(nativeEngine) || baseUrlConfigured(input.config, input.workspace);
  let appHostAuthorizationReady: boolean | null = null;
  if (desired.config && !desired.validationProblem) {
    try {
      const { readJidaiConnectMcpAppHostAuthorizationReady } = await import("./connect-mcp-server-catalog.js");
      appHostAuthorizationReady = await readJidaiConnectMcpAppHostAuthorizationReady(input.config, input.workspace.id, desired.config);
    } catch {
      appHostAuthorizationReady = null;
    }
  }
  let delivery = cloudMcpDeliveryState.snapshot(input.workspace, input.directory, desired.revision);
  const toolDenies = desired.present
    ? await diagnoseMcpToolDenies(input.workspace.path, JIDAI_CLOUD_MCP_NAME, expectedTools())
    : [];
  const failures: CloudMcpFailure[] = [];

  if (!desired.present) {
    failures.push(failure({
      code: "cloud_mcp_missing",
      stage: "desired_config",
      retryable: false,
      recommendedAction: "Connect Jidai Cloud",
      message: "No global jidai-cloud MCP desired config is persisted.",
      aliases: ["cloud_desired_missing"],
    }));
  }
  if (desired.validationProblem) {
    failures.push(failureFromValidationProblem(desired.validationProblem));
  }
  if (desired.present && !input.directory) {
    failures.push(failure({
      code: "workspace_directory_ambiguous",
      stage: "prerequisites",
      retryable: false,
      recommendedAction: "Set an explicit engine directory for this workspace",
      message: "Workspace has no exact engine directory, so Cloud MCP readiness cannot be claimed.",
    }));
  }
  if (desired.present && input.directory && !engineConfigured) {
    failures.push(failure({
      code: "engine_not_set_up",
      stage: "prerequisites",
      retryable: false,
      recommendedAction: "Start or attach an engine for this workspace",
      message: "Engine base URL is missing for this workspace.",
    }));
  }
  const denyFailure = firstFailureFromDenies(toolDenies);
  if (denyFailure) failures.push(denyFailure);

  let inspection: Inspection = {
    engine: { status: "not_checked" },
    engineInspection: engineInspectionNotChecked(),
    tools: splitPresentMissing([], expectedTools()),
    directTools: directToolsNotChecked(),
    providerProjection: providerProjectionNotChecked(input.providerModel),
    pluginCanaries: splitPresentMissing([], expectedCanaries()),
    experimentalToolIds: experimentalToolIdsNotChecked(),
    experimentalProviderTools: experimentalProviderToolsFromProjection(providerProjectionNotChecked(input.providerModel)),
    engineVersion: { expectedVersion: input.serverMetadata?.expectedEngineVersion ?? null, actualVersion: null, probe: "not_checked" },
    failures: [],
  };
  if (desired.present && desired.config && desired.revision && !desired.validationProblem && input.directory && engineConfigured) {
    inspection = await inspectJidaiCloud({
      engine: nativeEngine ? undefined : input.createWorkspaceEngineClient(input.config, input.workspace),
      nativeEngine,
      config: input.config,
      workspace: input.workspace,
      directory: input.directory,
      desiredConfig: desired.config,
      desiredRevision: desired.revision,
      directProbeReuse: input.directProbeReuse,
      bypassDirectProbeCache: input.bypassDirectProbeCache,
      providerModel: input.providerModel,
      probe: input.probe === true,
      refreshRegistrationFromLiveStatus: input.refreshRegistrationFromLiveStatus,
    });
    failures.push(...inspection.failures);
  }

  if (
    desired.present
    && desired.revision
    && failures.length === 0
    && (delivery.appliedRevision !== desired.revision || delivery.state !== "ready")
  ) {
    cloudMcpDeliveryState.markDesired(input.workspace, input.directory, desired.revision, desired.metadata);
    cloudMcpDeliveryState.markReady(input.workspace, input.directory, desired.revision);
    delivery = cloudMcpDeliveryState.snapshot(input.workspace, input.directory, desired.revision);
  }

  const firstFailure = chooseFirstFailure(failures);
  const compatibility = await compatibilitySnapshot({
    serverMetadata: input.serverMetadata,
    appMetadata: desired.metadata.app,
    directory: input.directory,
    inspection,
  });
  return {
    schemaVersion: 1,
    phase: phaseFromFailure(firstFailure),
    usable: firstFailure === null,
    usableByCurrentModel: usableByModel(inspection.providerProjection, firstFailure),
    connectCatalogEnabled: desired.metadata.connectCatalogEnabled,
    appHostAuthorizationReady,
    workspace: {
      id: input.workspace.id,
      type: input.workspace.workspaceType,
      directory: input.directory,
      path: input.workspace.path,
    },
    desired: {
      present: desired.present,
      name: JIDAI_CLOUD_MCP_NAME,
      revision: desired.revision,
      config: desired.redactedConfig,
      token: desired.metadata.token,
      ...(desired.metadata.org ? { org: desired.metadata.org } : {}),
      ...(desired.metadata.app ? { app: desired.metadata.app } : {}),
      updatedAt: desired.metadata.updatedAt,
    },
    delivery,
    engine: inspection.engine,
    engineInspection: inspection.engineInspection,
    tools: {
      expected: inspection.tools.expected,
      present: inspection.tools.present,
      missing: inspection.tools.missing,
      direct: {
        checked: inspection.directTools.checked,
        source: inspection.directTools.source,
        expected: inspection.directTools.expected,
        present: inspection.directTools.present,
        missing: inspection.directTools.missing,
        ...(inspection.directTools.trace ? { trace: inspection.directTools.trace } : {}),
        ...(inspection.directTools.error ? { error: inspection.directTools.error } : {}),
        ...(inspection.directTools.failure ? { failure: inspection.directTools.failure } : {}),
      },
      providerProjection: {
        checked: inspection.providerProjection.checked,
        ...(inspection.providerProjection.provider ? { provider: inspection.providerProjection.provider } : {}),
        ...(inspection.providerProjection.model ? { model: inspection.providerProjection.model } : {}),
        ...(inspection.providerProjection.source ? { source: inspection.providerProjection.source } : {}),
        ...(inspection.providerProjection.limitation ? { limitation: inspection.providerProjection.limitation } : {}),
        ...(inspection.providerProjection.modelExists !== undefined ? { modelExists: inspection.providerProjection.modelExists } : {}),
        ...(inspection.providerProjection.toolCalling !== undefined ? { toolCalling: inspection.providerProjection.toolCalling } : {}),
        present: inspection.providerProjection.present,
        missing: inspection.providerProjection.missing,
        ...(inspection.providerProjection.error ? { error: inspection.providerProjection.error } : {}),
      },
    },
    pluginCanaries: inspection.pluginCanaries,
    compatibility,
    toolDenies,
    firstFailure,
    checkedAt,
    durationMs: Date.now() - startedAtMs,
  };
}

export async function readJidaiCloudMcpHealth(input: ReadJidaiCloudMcpHealthInput): Promise<CloudMcpHealth> {
  return readJidaiCloudMcpHealthInternal(input);
}

