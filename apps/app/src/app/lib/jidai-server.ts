import { z } from "zod";
import { claudeCodeSignInSchema, parseClaudeAgentIntegrationList } from "./claude-agent";
import type { McpStatusMap } from "../types";
import type { ConnectionActionIntent } from "@jidai/types/connection-action-app";
import type { Message, Part, Session, Todo } from "@opencode-ai/sdk/v2/client";

import {
  agentContextDiagnosticsReportSchema,
  agentContextDiagnosticsRequestSchema,
  type AgentContextDiagnosticsReport,
  type AgentContextDiagnosticsRequest,
} from "@jidai/types/agent-context-diagnostics";
import { normalizeBaseUrl } from "@jidai/types/url";
import {
  AGENT_CONTEXT_DIAGNOSTICS_REQUEST_TIMEOUT_MS,
  requestAgentContextDiagnosticsPayload,
} from "./agent-context-diagnostics-transport";
import { desktopFetch, desktopFetchViaMain, desktopFetchAgentContextDiagnostics } from "./desktop";
import { isDesktopRuntime } from "./runtime-env";
import type { ExecResult, EngineConfigFile, WorkspaceInfo, WorkspaceList } from "./desktop";
import { claudeImportItemsSchema, claudeImportResultsSchema } from "./claude-import";

const fileSendGrantsSchema = z.object({
  enabled: z.boolean(),
  grants: z.array(z.object({ id: z.string(), kind: z.string(), account: z.string(), directory: z.string(), createdAt: z.string() })),
});
export type FileSendGrants = z.infer<typeof fileSendGrantsSchema>;

export type JidaiServerCapabilities = {
  skills: { read: boolean; write: boolean; source: "jidai" | "engine" };
  plugins: { read: boolean; write: boolean };
  mcp: { read: boolean; write: boolean };
  commands: { read: boolean; write: boolean };
  config: { read: boolean; write: boolean };
  engine?: { rollover: boolean };
  sandbox?: { enabled: boolean; backend: "none" | "docker" | "container" };
  proxy?: { engine: boolean };
  toolProviders?: {
    browser?: {
      enabled: boolean;
      placement: "in-sandbox" | "host-machine" | "client-machine" | "external";
      mode: "none" | "headless" | "interactive";
    };
    files?: {
      injection: boolean;
      outbox: boolean;
      inboxPath: string;
      outboxPath: string;
      maxBytes: number;
    };
  };
};

export interface EngineActivityCount {
  verdict: "idle" | "busy" | "unknown";
  busySessions: number;
  waitingRequests: number;
}

export interface EngineActivity {
  v1: EngineActivityCount;
  v2: EngineActivityCount | null;
}

function parseEngineActivityCount(value: unknown): EngineActivityCount | null {
  if (!value || typeof value !== "object" || !("verdict" in value)) return null;
  const verdict = value.verdict;
  if (verdict !== "idle" && verdict !== "busy" && verdict !== "unknown") return null;
  const count = (key: "busySessions" | "waitingRequests") => {
    const raw: unknown = key in value ? Reflect.get(value, key) : 0;
    return typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : 0;
  };
  return { verdict, busySessions: count("busySessions"), waitingRequests: count("waitingRequests") };
}

function parseEngineActivity(value: unknown): EngineActivity {
  const v1 = value && typeof value === "object" && "v1" in value ? parseEngineActivityCount(value.v1) : null;
  if (!v1) throw new Error("Invalid engine activity response.");
  const v2 = value && typeof value === "object" && "v2" in value ? parseEngineActivityCount(value.v2) : null;
  return { v1, v2 };
}

export interface EngineV2PreviewStatus {
  enabled: boolean;
  running: boolean;
  chatRouting: boolean;
  liveProviderSync?: boolean;
  engineOrigin?: "fresh" | "manual" | "forced" | "reverted";
  engineChangedAt?: string;
  engineForced?: boolean;
  version?: string;
  pid?: number;
  binSource?: string;
  v2Only?: boolean;
  v1UnavailableReason?: string;
  mirroredProviderIds: string[];
  skippedProviderIds: string[];
  skippedProviders?: EngineV2SkippedProvider[];
  catalogModelIds: string[];
  lastMirroredAt?: string;
  lastError?: string;
}

export type EngineV2SkippedProviderReason = "policy" | "oauth" | "unsupported" | "metadata" | "credentials";

export interface EngineV2SkippedProvider {
  id: string;
  reason: EngineV2SkippedProviderReason;
}

const ENGINE_V2_SKIP_REASONS: readonly EngineV2SkippedProviderReason[] = ["policy", "oauth", "unsupported", "metadata", "credentials"];

function parseEngineV2SkippedProviders(value: unknown): EngineV2SkippedProvider[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.flatMap((item): EngineV2SkippedProvider[] => {
    if (!item || typeof item !== "object" || !("id" in item) || typeof item.id !== "string" || !item.id) return [];
    const reason = "reason" in item ? ENGINE_V2_SKIP_REASONS.find((known) => known === item.reason) : undefined;
    return [{ id: item.id, reason: reason ?? "unsupported" }];
  });
}

const workspaceDefaultModelRefSchema = z.object({
  providerID: z.string(),
  modelID: z.string(),
  variant: z.string().optional(),
});

const workspaceDefaultModelStateSchema = z.object({
  model: workspaceDefaultModelRefSchema.nullable(),
  updatedAt: z.number().nullable(),
});

export type WorkspaceDefaultModelRef = z.infer<typeof workspaceDefaultModelRefSchema>;
export type WorkspaceDefaultModelState = z.infer<typeof workspaceDefaultModelStateSchema>;

function parseWorkspaceDefaultModelState(value: unknown): WorkspaceDefaultModelState {
  const parsed = workspaceDefaultModelStateSchema.safeParse(value);
  if (!parsed.success) throw new JidaiServerError(502, "invalid_response", "Invalid folder default model response");
  return parsed.data;
}

function parseEngineV2PreviewStatus(value: unknown): EngineV2PreviewStatus {
  if (
    !value || typeof value !== "object" ||
    !("enabled" in value) || typeof value.enabled !== "boolean" ||
    !("running" in value) || typeof value.running !== "boolean" ||
    !("mirroredProviderIds" in value) || !Array.isArray(value.mirroredProviderIds) || !value.mirroredProviderIds.every((item) => typeof item === "string") ||
    !("skippedProviderIds" in value) || !Array.isArray(value.skippedProviderIds) || !value.skippedProviderIds.every((item) => typeof item === "string") ||
    !("catalogModelIds" in value) || !Array.isArray(value.catalogModelIds) || !value.catalogModelIds.every((item) => typeof item === "string")
  ) {
    throw new Error("Invalid the engine engine preview status response.");
  }
  const skippedProviders = parseEngineV2SkippedProviders("skippedProviders" in value ? value.skippedProviders : undefined);
  return {
    ...("engineOrigin" in value && (value.engineOrigin === "fresh" || value.engineOrigin === "manual"
      || value.engineOrigin === "forced" || value.engineOrigin === "reverted") ? { engineOrigin: value.engineOrigin } : {}),
    ...("engineChangedAt" in value && typeof value.engineChangedAt === "string" ? { engineChangedAt: value.engineChangedAt } : {}),
    ...("engineForced" in value && typeof value.engineForced === "boolean" ? { engineForced: value.engineForced } : {}),
    ...("v2Only" in value && typeof value.v2Only === "boolean" ? { v2Only: value.v2Only } : {}),
    ...("v1UnavailableReason" in value && typeof value.v1UnavailableReason === "string"
      ? { v1UnavailableReason: value.v1UnavailableReason } : {}),
    enabled: value.enabled,
    running: value.running,
    chatRouting: "chatRouting" in value && typeof value.chatRouting === "boolean" ? value.chatRouting : false,
    ...("liveProviderSync" in value && typeof value.liveProviderSync === "boolean"
      ? { liveProviderSync: value.liveProviderSync } : {}),
    version: "version" in value && typeof value.version === "string" ? value.version : undefined,
    pid: "pid" in value && typeof value.pid === "number" ? value.pid : undefined,
    binSource: "binSource" in value && typeof value.binSource === "string" ? value.binSource : undefined,
    mirroredProviderIds: value.mirroredProviderIds,
    skippedProviderIds: value.skippedProviderIds,
    ...(skippedProviders ? { skippedProviders } : {}),
    catalogModelIds: value.catalogModelIds,
    lastMirroredAt: "lastMirroredAt" in value && typeof value.lastMirroredAt === "string" ? value.lastMirroredAt : undefined,
    lastError: "lastError" in value && typeof value.lastError === "string" ? value.lastError : undefined,
  };
}

export type JidaiServerStatus = "connected" | "disconnected" | "limited";

export type JidaiServerDiagnostics = {
  ok: boolean;
  version: string;
  uptimeMs: number;
  readOnly: boolean;
  approval: { mode: "manual" | "auto"; timeoutMs: number };
  corsOrigins: string[];
  workspaceCount: number;
  activeWorkspaceId?: string | null;
  selectedWorkspaceId?: string | null;
  workspace: JidaiWorkspaceInfo | null;
  authorizedRoots: string[];
  server: { host: string; port: number; configPath?: string | null };
  tokenSource: { client: string; host: string };
};

export type JidaiRuntimeServiceName = "jidai-server" | "engine";

export type JidaiRuntimeServiceSnapshot = {
  name: JidaiRuntimeServiceName;
  enabled: boolean;
  running: boolean;
  targetVersion: string | null;
  actualVersion: string | null;
  upgradeAvailable: boolean;
};

export type JidaiDiskSpace = {
  freeBytes: number | null;
  totalBytes: number | null;
  level: "ok" | "low" | "critical";
};

export const jidaiDiskFullEvent = "jidai-disk-full";

export type JidaiRuntimeSnapshot = {
  ok: boolean;
  worker?: {
    workspace: string;
    sandboxMode: string;
  };
  upgrade?: {
    status: "idle" | "running" | "failed";
    startedAt: number | null;
    finishedAt: number | null;
    error: string | null;
    operationId: string | null;
    services: JidaiRuntimeServiceName[];
  };
  services: JidaiRuntimeServiceSnapshot[];
};

export type JidaiServerSettings = {
  urlOverride?: string;
  portOverride?: number;
  token?: string;
  hostToken?: string;
};

export type JidaiWorkspaceInfo = WorkspaceInfo;

export type JidaiWorkspaceList = {
  items: JidaiWorkspaceInfo[];
  workspaces?: WorkspaceInfo[];
  activeId?: string | null;
};

export type JidaiSessionMessage = {
  info: Message;
  parts: Part[];
};

export type JidaiSessionSnapshot = {
  session: Session;
  messages: JidaiSessionMessage[];
  pagination?: { before?: string; nextCursor: string | null; limit: number };
  todos: Todo[];
  status:
    | { type: "idle" }
    | { type: "busy" }
    | { type: "retry"; attempt: number; message: string; next: number };
};

export type JidaiSessionHistory = Pick<JidaiSessionSnapshot, "session" | "messages" | "pagination">
  & Partial<Pick<JidaiSessionSnapshot, "status" | "todos">>;

export type JidaiPluginItem = {
  spec: string;
  source: "config" | "dir.project" | "dir.global";
  scope: "project" | "global";
  path?: string;
};

export type JidaiSkillItem = {
  name: string;
  path: string;
  description: string;
  scope: "project" | "global";
  trigger?: string;
  error?: string;
};

export type JidaiSkillContent = {
  item: JidaiSkillItem;
  content: string;
};

export type JidaiWorkspaceFileContent = {
  path: string;
  content: string;
  bytes: number;
  updatedAt: number;
};

export type JidaiWorkspaceFileWriteResult = {
  ok: boolean;
  path: string;
  bytes: number;
  updatedAt: number;
  revision?: string;
};

export type JidaiWorkspaceCatalogEntry = {
  path: string;
  kind: "file" | "dir";
  size: number;
  mtimeMs: number;
  revision: string;
};

export type JidaiWorkspaceCatalog = {
  incomplete?: boolean;
  skippedDirectories?: string[];
  items: JidaiWorkspaceCatalogEntry[];
  total: number;
  truncated: boolean;
};

export type JidaiAuthorizedFoldersResponse = {
  folders: string[];
  hiddenCount: number;
  workspaceRoot: string;
};

export type JidaiSandboxSettingsResponse = {
  useSandbox: boolean;
  forceSandbox: boolean;
  effectiveUseSandbox: boolean;
  effectiveForceSandbox: boolean;
  managedUse: boolean;
  managedForce: boolean;
  pending: boolean;
  verification: "verified" | "refreshing" | "checking" | "unavailable";
  allowHostExecution: boolean;
  effectiveAllowHostExecution: boolean;
  managed: boolean;
};

export type SandboxSettingsUpdate = { useSandbox?: boolean; forceSandbox?: boolean };
export type SandboxStepId = "download" | "start" | "folders";
export type SandboxFailureCode = "unsupported_platform" | "virtualization_unavailable" | "image_failed" | "start_failed"
  | "folders_failed" | "timed_out" | "unavailable";
export type JidaiSandboxStatusResponse = {
  mode: "off" | "use" | "force";
  state: "off" | "idle" | "preparing" | "ready" | "failed" | "unsupported";
  steps: { id: SandboxStepId; state: "waiting" | "active" | "done"; completedBytes?: number; totalBytes?: number }[];
  imageBytes: number | null;
  imageSource: "bundled" | "download";
  estimatedRemainingMs: number | null;
  startedAt: number | null;
  readyAt: number | null;
  lastPrepareMs: number | null;
  folders: { path: string; access: "rw" | "ro"; kind: "workspace" | "folder" }[];
  error: { code: SandboxFailureCode; message: string; action: string | null; retryable: boolean } | null;
};

export type JidaiPermissionAction = "allow" | "ask" | "deny";
export type JidaiPermissionSource = "engine" | "global" | "jidai" | "workspace";
export type JidaiEffectivePermissionKey =
  | "shell"
  | "edit"
  | "web"
  | "mcp"
  | "outside_folders"
  | "env_files"
  | "doom_loop";

export type JidaiEffectivePermissionRow = {
  key: JidaiEffectivePermissionKey;
  permission: string;
  action: JidaiPermissionAction;
  rule: { permission: string; pattern: string; action: JidaiPermissionAction } | null;
  source: JidaiPermissionSource | null;
  exceptions: number;
};

export type JidaiEffectivePermissionsResponse = {
  agent: string;
  rows: JidaiEffectivePermissionRow[];
  files: { workspace: string; global: string };
};

export type JidaiAuthorizedFoldersUpdateResponse = {
  folders: string[];
  hiddenCount: number;
  updatedAt: number;
};

export type JidaiRuntimeDisabledProvidersResult = {
  ok: true;
  disabledProviders: string[];
};

export type JidaiRuntimeConfigStatus = {
  runtime: Record<string, unknown>;
  runtimeKeys: string[];
  effectiveRuntime: Record<string, unknown>;
  managedFilePath: string;
  managedFileRebuiltAt: number | null;
  managedFileContentRedacted: string | null;
  sources?: {
    projectEngine: { path: string; exists: boolean; keys: string[]; config: Record<string, unknown> };
    globalEngine: { path: string; exists: boolean; keys: string[]; config: Record<string, unknown> };
    runtimeDatabase: { keys: string[]; config: Record<string, unknown> };
    injected: { keys: string[]; config: Record<string, unknown> };
  };
  userEngine: {
    path: string;
    exists: boolean;
    keys: string[];
  };
};

function arrayBufferToBase64(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  let binary = "";
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

export type JidaiCommandItem = {
  name: string;
  description?: string;
  template: string;
  agent?: string;
  model?: string | null;
  subtask?: boolean;
  scope: "workspace" | "global";
};

export type JidaiMcpItem = {
  name: string;
  config: Record<string, unknown>;
  source: "config.project" | "config.global" | "config.remote";
  disabledByTools?: boolean;
  managedOAuth?: JidaiManagedMcpConnection | null;
};

export type JidaiMcpAppResource = {
  hostConnectionActions?: true;
  launchId?: string;
  refresh?: { resourceDigest: string; expiresAt: number };
  serverName: string;
  toolName: string;
  resourceUri: string;
  html: string;
  csp: {
    connectDomains: string[];
    resourceDomains: string[];
    frameDomains: string[];
    baseUriDomains: string[];
  };
  prefersBorder: boolean;
};

export type JidaiMcpAppLaunchReference = {
  connectionId?: string;
  toolName: string;
  resourceUri: string;
  arguments: Record<string, unknown>;
};

export type JidaiMcpAppCatalogApp = {
  serverName: string;
  connectionId?: string;
  toolName: string;
  projectedToolName: string;
  resourceUri: string;
  title: string | null;
  description: string | null;
  requiresInput: boolean;
  requiresApproval: boolean;
};

export type JidaiMcpAppCatalogServer = {
  serverName: string;
  displayName?: string;
  connectionId?: string;
  reachable: boolean;
  error?: string;
  apps: JidaiMcpAppCatalogApp[];
};

export type JidaiMcpAppToolResult = {
  hostAction?: ConnectionActionIntent;
  content: Array<Record<string, unknown>>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
  _meta?: Record<string, unknown>;
};

export type JidaiMcpAppSandbox = {
  url: string;
  expectedOrigin: string;
  sandbox: "allow-scripts" | "allow-scripts allow-same-origin";
};

export function normalizeMcpAppHostOrigin(hostOrigin: string): string {
  return hostOrigin === "file://" ? "null" : hostOrigin;
}

export function mcpAppSandbox(baseUrl: string, app: JidaiMcpAppResource, hostOrigin: string): JidaiMcpAppSandbox {
  const messageOrigin = normalizeMcpAppHostOrigin(hostOrigin);
  const url = new URL(`${baseUrl}/mcp-apps/sandbox.html`);
  if (url.origin === hostOrigin) {
    if (url.hostname === "localhost") url.hostname = "127.0.0.1";
    else if (url.hostname === "127.0.0.1") url.hostname = "localhost";
  }
  const version = String(import.meta.env.VITE_JIDAI_MCP_APP_SANDBOX_VERSION ?? "").trim();
  if (version) url.searchParams.set("v", version);
  url.searchParams.set("csp", JSON.stringify(app.csp));
  url.searchParams.set("hostOrigin", messageOrigin);
  const sameOrigin = url.origin === messageOrigin;
  return {
    url: url.toString(),
    expectedOrigin: sameOrigin ? "null" : url.origin,
    sandbox: sameOrigin ? "allow-scripts" : "allow-scripts allow-same-origin",
  };
}

export type JidaiManagedMcpConnection = {
  name: string;
  serverUrl: string;
  enabled: boolean;
  status: "needs_auth" | "connecting" | "connected" | "reconnect_required";
  lastError: string | null;
  hasCredential: boolean;
  updatedAt: number;
};

export type JidaiManagedOAuthState = {
  available: boolean;
  recovery: { at: number; reason: string; quarantinedTo: string } | null;
};

export type JidaiManagedMcpStartResult =
  | { status: "connected" }
  | { status: "needs_auth"; authorizeUrl: string };

export type JidaiMcpEngineSync = {
  status: "ok" | "failed";
  at: number;
  failures: Array<{ name: string; status?: number; message?: string }>;
};

export type JidaiWorkspaceExport = {
  workspaceId: string;
  exportedAt: number;
  engine?: Record<string, unknown>;
  jidai?: Record<string, unknown>;
  skills?: Array<{ name: string; description?: string; trigger?: string; content: string }>;
  commands?: Array<{ name: string; description?: string; template?: string }>;
  files?: Array<{ path: string; content: string }>;
};

export type JidaiWorkspaceExportSensitiveMode = "auto" | "include" | "exclude";

export type JidaiWorkspaceExportWarning = {
  id: string;
  label: string;
  detail: string;
};

export type JidaiExtensionActionCall = {
  extensionId: string;
  action: string;
  args?: Record<string, unknown>;
  context?: Record<string, unknown>;
};

export type JidaiExtensionActionResult =
  | {
    ok: true;
    extensionId: string;
    action: string;
    result: unknown;
    context?: Record<string, unknown>;
  }
  | {
    ok: false;
    error: string;
    message: string;
  };

export type JidaiResolvedArtifactTarget = {
  id: string;
  kind: "file" | "url";
  value: string;
  name: string;
  preview: "browser" | "markdown" | "code" | "sheet" | "slides" | "document" | "image" | "pdf" | "html" | "text" | "external";
  confidence: number;
  reason: string;
  exists?: boolean;
  size?: number;
  updatedAt?: number;
  contentType?: string;
  resolvedPath?: string;
  fileScope?: "workspace" | "conversation";
};

export type JidaiWorkspaceFileStat = {
  ok: boolean;
  path: string;
  exists: boolean;
  kind?: "file" | "dir" | "other";
  size?: number;
  updatedAt?: number;
};

export type JidaiInboxItem = {
  id: string;
  name?: string;
  path?: string;
  size?: number;
  updatedAt?: number;
};

export type JidaiInboxList = {
  items: JidaiInboxItem[];
};

export type JidaiInboxUploadResult = {
  ok: boolean;
  path: string;
  bytes: number;
};

export type JidaiUserEnvItem = {
  key: string;
  updatedAt: number;
  hasValue: boolean;
  value?: string;
};

export type JidaiActor = {
  type: "remote" | "host";
  clientId?: string;
  tokenHash?: string;
};

export type JidaiAuditEntry = {
  id: string;
  workspaceId: string;
  actor: JidaiActor;
  action: string;
  target: string;
  summary: string;
  timestamp: number;
};

export type JidaiReloadTrigger = {
  type: "skill" | "plugin" | "config" | "mcp" | "agent" | "command";
  name?: string;
  action?: "added" | "removed" | "updated";
  path?: string;
};

export type JidaiReloadEvent = {
  id: string;
  seq: number;
  workspaceId: string;
  reason: "plugins" | "skills" | "mcp" | "config" | "agents" | "commands";
  trigger?: JidaiReloadTrigger;
  timestamp: number;
};

export type JidaiUiControlRequest = {
  id: string;
  kind: "context" | "query" | "command";
  input: unknown;
  createdAt: number;
};

export type JidaiSessionGroupDefinition = {
  id: string;
  label: string;
};

export type JidaiSessionGroupState = {
  groups: JidaiSessionGroupDefinition[];
  assignments: Record<string, string>;
};

export type JidaiSessionGroupEvent = {
  id: string;
  seq: number;
  workspaceId: string;
  type: "session_groups.updated";
  action: "created" | "updated" | "deleted" | "assigned" | "reordered" | "imported";
  groupId?: string;
  sessionId?: string;
  timestamp: number;
};

const STORAGE_URL_OVERRIDE = "jidai.server.urlOverride";
const STORAGE_PORT_OVERRIDE = "jidai.server.port";
const STORAGE_TOKEN = "jidai.server.token";
const STORAGE_HOST_AUTH_KEY = "jidai.server.hostToken";
const LEGACY_STORAGE_REMOTE_ACCESS = "jidai.server.remoteAccessEnabled";

type JidaiBootstrap = {
  token?: string;
};

declare global {
  interface Window {
    __JIDAI_BOOTSTRAP__?: JidaiBootstrap;
  }
}

export function normalizeJidaiServerUrl(input: string) {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const withProtocol = /^https?:\/\//.test(trimmed) ? trimmed : `http://${trimmed}`;
  return normalizeBaseUrl(withProtocol);
}

export function isLoopbackJidaiServerUrl(input: string) {
  const normalized = normalizeJidaiServerUrl(input) ?? "";
  if (!normalized) return false;
  try {
    const hostname = new URL(normalized).hostname.toLowerCase();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
  } catch {
    return false;
  }
}

export function parseJidaiWorkspaceIdFromUrl(input: string) {
  const normalized = normalizeJidaiServerUrl(input) ?? "";
  if (!normalized) return null;

  try {
    const url = new URL(normalized);
    const segments = url.pathname.split("/").filter(Boolean);
    const legacyIndex = segments.indexOf("w");
    if (legacyIndex >= 0 && segments[legacyIndex + 1]) {
      return decodeURIComponent(segments[legacyIndex + 1]);
    }
    const workspaceIndex = segments.indexOf("workspace");
    if (workspaceIndex >= 0 && segments[workspaceIndex + 1]) {
      return decodeURIComponent(segments[workspaceIndex + 1]);
    }
    return null;
  } catch {
    const match = normalized.match(/\/(?:w|workspace)\/([^/?#]+)/);
    if (!match?.[1]) return null;
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }
}

export function buildJidaiWorkspaceBaseUrl(hostUrl: string, workspaceId?: string | null) {
  const normalized = normalizeJidaiServerUrl(hostUrl) ?? "";
  if (!normalized) return null;

  try {
    const url = new URL(normalized);
    const segments = url.pathname.split("/").filter(Boolean);
    const workspaceIndex = segments.indexOf("workspace");
    const legacyIndex = segments.indexOf("w");
    const mountIndex = workspaceIndex >= 0 ? workspaceIndex : legacyIndex;
    if (mountIndex >= 0 && segments[mountIndex + 1]) {
      const prefix = segments.slice(0, mountIndex).join("/");
      url.pathname = `${prefix ? `/${prefix}` : ""}/workspace/${encodeURIComponent(
        decodeURIComponent(segments[mountIndex + 1]),
      )}`;
      return url.toString().replace(/\/+$/, "");
    }

    const id = (workspaceId ?? "").trim();
    if (!id) return url.toString().replace(/\/+$/, "");

    const basePath = url.pathname.replace(/\/+$/, "");
    url.pathname = `${basePath}/workspace/${encodeURIComponent(id)}`;
    return url.toString().replace(/\/+$/, "");
  } catch {
    const id = (workspaceId ?? "").trim();
    if (!id) return normalized;
    return `${normalized.replace(/\/+$/, "")}/workspace/${encodeURIComponent(id)}`;
  }
}

export type JidaiConnectInvite = {
  url: string;
  token?: string;
  startup?: "server";
  autoConnect?: boolean;
};

export function readJidaiServerSettings(): JidaiServerSettings {
  if (typeof window === "undefined") return {};
  try {
    const urlOverride = normalizeJidaiServerUrl(
      window.localStorage.getItem(STORAGE_URL_OVERRIDE) ?? "",
    );
    const portRaw = window.localStorage.getItem(STORAGE_PORT_OVERRIDE) ?? "";
    const portOverride = portRaw ? Number(portRaw) : undefined;
    const token = window.localStorage.getItem(STORAGE_TOKEN) ?? undefined;
    const hostToken = window.localStorage.getItem(STORAGE_HOST_AUTH_KEY) ?? undefined;
    return {
      urlOverride: urlOverride ?? undefined,
      portOverride: Number.isNaN(portOverride) ? undefined : portOverride,
      token: token?.trim() || undefined,
      hostToken: hostToken?.trim() || undefined,
    };
  } catch {
    return {};
  }
}

export function writeJidaiServerSettings(next: JidaiServerSettings): JidaiServerSettings {
  if (typeof window === "undefined") return next;
  try {
    const urlOverride = normalizeJidaiServerUrl(next.urlOverride ?? "");
    const portOverride = typeof next.portOverride === "number" ? next.portOverride : undefined;
    const token = next.token?.trim() || undefined;
    const hostToken = next.hostToken?.trim() || undefined;

    if (urlOverride) {
      window.localStorage.setItem(STORAGE_URL_OVERRIDE, urlOverride);
    } else {
      window.localStorage.removeItem(STORAGE_URL_OVERRIDE);
    }

    if (typeof portOverride === "number" && !Number.isNaN(portOverride)) {
      window.localStorage.setItem(STORAGE_PORT_OVERRIDE, String(portOverride));
    } else {
      window.localStorage.removeItem(STORAGE_PORT_OVERRIDE);
    }

    if (token) {
      window.localStorage.setItem(STORAGE_TOKEN, token);
    } else {
      window.localStorage.removeItem(STORAGE_TOKEN);
    }

    if (hostToken) {
      window.localStorage.setItem(STORAGE_HOST_AUTH_KEY, hostToken);
    } else {
      window.localStorage.removeItem(STORAGE_HOST_AUTH_KEY);
    }

    window.localStorage.removeItem(LEGACY_STORAGE_REMOTE_ACCESS);

    return readJidaiServerSettings();
  } catch {
    return next;
  }
}

function readForceEnvSettingsFlag(): boolean {
  const raw =
    typeof import.meta !== "undefined" && typeof import.meta.env?.VITE_JIDAI_FORCE_ENV_SETTINGS === "string"
      ? import.meta.env.VITE_JIDAI_FORCE_ENV_SETTINGS.trim()
      : "";
  return /^(1|true|yes|on)$/i.test(raw);
}

export function hydrateJidaiServerSettingsFromEnv() {
  if (typeof window === "undefined") return;

  const envUrl = typeof import.meta.env?.VITE_JIDAI_URL === "string"
    ? import.meta.env.VITE_JIDAI_URL.trim()
    : "";
  const envPort = typeof import.meta.env?.VITE_JIDAI_PORT === "string"
    ? import.meta.env.VITE_JIDAI_PORT.trim()
    : "";
  const envToken = typeof import.meta.env?.VITE_JIDAI_TOKEN === "string"
    ? import.meta.env.VITE_JIDAI_TOKEN.trim()
    : "";
  const envHostToken = typeof import.meta.env?.VITE_JIDAI_HOST_TOKEN === "string"
    ? import.meta.env.VITE_JIDAI_HOST_TOKEN.trim()
    : "";
  const bootstrapToken = typeof window.__JIDAI_BOOTSTRAP__?.token === "string"
    ? window.__JIDAI_BOOTSTRAP__.token.trim()
    : "";
  const forceEnvSettings = readForceEnvSettingsFlag();

  if (!envUrl && !envPort && !envToken && !envHostToken && !bootstrapToken) return;

  try {
    const current = readJidaiServerSettings();
    const next: JidaiServerSettings = { ...current };
    let changed = false;

    if (envUrl && (forceEnvSettings || !current.urlOverride)) {
      const normalized = normalizeJidaiServerUrl(
        envUrl === "/api/jidai" ? new URL(envUrl, window.location.origin).href : envUrl,
      );
      if (normalized && normalized !== current.urlOverride) {
        next.urlOverride = normalized;
        changed = true;
      }
    }

    if (envPort && (forceEnvSettings || !current.portOverride)) {
      const parsed = Number(envPort);
      if (Number.isFinite(parsed) && parsed > 0 && parsed !== current.portOverride) {
        next.portOverride = parsed;
        changed = true;
      }
    }

    if (bootstrapToken && current.token !== bootstrapToken) {
      next.token = bootstrapToken;
      changed = true;
    } else if (envToken && (forceEnvSettings || !current.token) && current.token !== envToken) {
      next.token = envToken;
      changed = true;
    }

    if (envHostToken && (forceEnvSettings || !current.hostToken) && current.hostToken !== envHostToken) {
      next.hostToken = envHostToken;
      changed = true;
    } else if (forceEnvSettings && !envHostToken && current.hostToken) {
      next.hostToken = undefined;
      changed = true;
    }

    if (changed) {
      writeJidaiServerSettings(next);
    }
  } catch {
  }
}

export function clearJidaiServerSettings() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_URL_OVERRIDE);
    window.localStorage.removeItem(STORAGE_PORT_OVERRIDE);
    window.localStorage.removeItem(STORAGE_TOKEN);
    window.localStorage.removeItem(STORAGE_HOST_AUTH_KEY);
    window.localStorage.removeItem(LEGACY_STORAGE_REMOTE_ACCESS);
  } catch {
  }
}

export class JidaiServerError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function buildHeaders(
  token?: string,
  hostToken?: string,
  extra?: Record<string, string>,
) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (hostToken) {
    headers["X-Jidai-Host-Token"] = hostToken;
  }
  if (extra) {
    Object.assign(headers, extra);
  }
  return headers;
}

function buildAuthHeaders(token?: string, hostToken?: string, extra?: Record<string, string>) {
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (hostToken) {
    headers["X-Jidai-Host-Token"] = hostToken;
  }
  if (extra) {
    Object.assign(headers, extra);
  }
  return headers;
}

const JIDAI_STREAM_URL_RE = /\/events(\b|\?)|\/event-stream\b|\/stream\b/;

function isStreamUrl(url: string): boolean {
  return JIDAI_STREAM_URL_RE.test(url);
}

const resolveFetch = (url?: string) => {
  if (!isDesktopRuntime()) return globalThis.fetch;
  if (url && isStreamUrl(url)) {
    return typeof window !== "undefined" ? window.fetch.bind(window) : globalThis.fetch;
  }
  return desktopFetch;
};

const DEFAULT_JIDAI_SERVER_TIMEOUT_MS = 10_000;
const ENGINE_RELOAD_TIMEOUT_MS = 60_000;
const UPLOAD_MIN_BYTES_PER_SECOND = 256 * 1024;

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

async function withRequestTimeout<T>(
  work: (signal: AbortSignal | null | undefined) => Promise<T>,
  signal: AbortSignal | null | undefined,
  timeoutMs: number,
) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return work(signal);

  const controller = new AbortController();
  const requestSignal = signal ? AbortSignal.any([controller.signal, signal]) : controller.signal;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error("Request timed out."));
      controller.abort();
    }, timeoutMs);
  });
  try {
    return await Promise.race([work(requestSignal), timeout]);
  } catch (error) {
    if (error && typeof error === "object" && "name" in error && error.name === "AbortError") {
      throw new Error("Request timed out.");
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

function fetchWithTimeout(fetchImpl: FetchLike, url: string, init: RequestInit, timeoutMs: number) {
  return withRequestTimeout((signal) => fetchImpl(url, { ...init, signal }), init.signal, timeoutMs);
}

async function requestJson<T>(
  baseUrl: string,
  path: string,
  options: { method?: string; token?: string; hostToken?: string; body?: unknown; timeoutMs?: number; signal?: AbortSignal; desktopTransport?: "main"; redirect?: "error" } = {},
): Promise<T> {
  const url = `${baseUrl}${path}`;
  const fetchImpl = options.desktopTransport === "main" && isDesktopRuntime() ? desktopFetchViaMain : resolveFetch(url);
  const { response, text } = await withRequestTimeout(async (signal) => {
    const response = await fetchImpl(url, {
      method: options.method ?? "GET",
      signal,
      ...(options.redirect ? { redirect: options.redirect } : {}),
      headers: buildHeaders(options.token, options.hostToken),
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    return { response, text: await response.text() };
  }, options.signal, options.timeoutMs ?? DEFAULT_JIDAI_SERVER_TIMEOUT_MS);

  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch (error) {
    if (response.ok || response.status !== 404) throw error;
  }

  if (!response.ok) {
    const code = typeof json?.code === "string" ? json.code : "request_failed";
    const message = typeof json?.message === "string" ? json.message : response.statusText;
    if (code === "insufficient_storage" && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(jidaiDiskFullEvent));
    }
    throw new JidaiServerError(response.status, code, message, json?.details);
  }

  return json as T;
}

async function requestAgentContextDiagnosticsJson(
  baseUrl: string,
  path: string,
  options: {
    token?: string;
    hostToken?: string;
    body: AgentContextDiagnosticsRequest;
    timeoutMs: number;
  },
): Promise<unknown> {
  const url = `${baseUrl}${path}`;
  const result = await requestAgentContextDiagnosticsPayload({
    url,
    init: {
      method: "POST",
      headers: buildHeaders(options.token, options.hostToken),
      body: JSON.stringify(options.body),
    },
    timeoutMs: options.timeoutMs,
    fetchImpl: (input, init, deadlineAtMs) => isDesktopRuntime()
      ? desktopFetchAgentContextDiagnostics(input, init, deadlineAtMs)
      : globalThis.fetch(input, init),
  });

  if (!result.response.ok) {
    const payload = result.payload;
    const code = payload && typeof payload === "object" && "code" in payload && typeof payload.code === "string"
      ? payload.code
      : "request_failed";
    const message = payload && typeof payload === "object" && "message" in payload && typeof payload.message === "string"
      ? payload.message
      : result.response.statusText;
    const details = payload && typeof payload === "object" && "details" in payload
      ? payload.details
      : undefined;
    throw new JidaiServerError(result.response.status, code, message, details);
  }

  return result.payload;
}

async function requestUploadRaw(
  baseUrl: string,
  path: string,
  options: { method?: string; token?: string; hostToken?: string; body?: FormData | File; contentType?: string; timeoutMs?: number } = {},
): Promise<{ ok: boolean; status: number; text: string }>{
  const url = `${baseUrl}${path}`;
  const fetchImpl = resolveFetch(url);
  const response = await fetchWithTimeout(
    fetchImpl,
    url,
    {
      method: options.method ?? "POST",
      headers: buildAuthHeaders(options.token, options.hostToken, options.contentType ? { "Content-Type": options.contentType } : undefined),
      body: options.body,
    },
    options.timeoutMs ?? DEFAULT_JIDAI_SERVER_TIMEOUT_MS,
  );
  const text = await response.text();
  return { ok: response.ok, status: response.status, text };
}

async function requestBinary(
  baseUrl: string,
  path: string,
  options: { method?: string; token?: string; hostToken?: string; timeoutMs?: number } = {},
): Promise<{ data: ArrayBuffer; contentType: string | null; filename: string | null }>{
  const url = `${baseUrl}${path}`;
  const fetchImpl = resolveFetch(url);
  const response = await fetchWithTimeout(
    fetchImpl,
    url,
    {
      method: options.method ?? "GET",
      headers: buildAuthHeaders(options.token, options.hostToken),
    },
    options.timeoutMs ?? DEFAULT_JIDAI_SERVER_TIMEOUT_MS,
  );

  if (!response.ok) {
    const text = await response.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    const code = typeof json?.code === "string" ? json.code : "request_failed";
    const message = typeof json?.message === "string" ? json.message : response.statusText;
    throw new JidaiServerError(response.status, code, message, json?.details);
  }

  const contentType = response.headers.get("content-type");
  const disposition = response.headers.get("content-disposition") ?? "";
  const filenameMatch = disposition.match(/filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i);
  const filenameRaw = filenameMatch?.[1] ?? filenameMatch?.[2] ?? null;
  const filename = filenameRaw ? decodeURIComponent(filenameRaw) : null;
  const data = await response.arrayBuffer();
  return { data, contentType, filename };
}

export type WorkspaceRunMode = "default" | "approve" | "run-everything";
export type WorkspaceRunModeResponse = {
  mode: WorkspaceRunMode | null;
  catchAll: "ask" | "allow" | "deny" | null;
  path: string;
  supported: boolean;
  reason?: string;
  refreshPending: boolean;
};
export type WorkspaceRunModeUpdate = WorkspaceRunModeResponse & {
  changed: boolean;
  refresh: "reloaded" | "deferred" | "skipped";
};

export function createJidaiServerClient(options: { baseUrl: string; token?: string; hostToken?: string }) {
  const baseUrl = options.baseUrl.replace(/\/+$/, "");
  const token = options.token;
  const hostToken = options.hostToken;

  const timeouts = {
    health: 3_000,
    capabilities: 6_000,
    listWorkspaces: 8_000,
    activateWorkspace: 10_000,
    deleteWorkspace: 10_000,
    sessionRead: 12_000,
    status: 6_000,
    diagnostics: AGENT_CONTEXT_DIAGNOSTICS_REQUEST_TIMEOUT_MS,
    config: 10_000,
    permissionsRead: 8_000,
    workspaceExport: 30_000,
    binary: 60_000,
  };

  return {
    baseUrl,
    claudeAgentIntegration: async (workspaceId: string) => {
      return parseClaudeAgentIntegrationList(await requestJson<unknown>(baseUrl, `/workspace/${encodeURIComponent(workspaceId)}/engine2/api/integration`, { token, timeoutMs: timeouts.config }));
    },
    connectClaudeAgent: (workspaceId: string) => requestJson<void>(baseUrl, `/workspace/${encodeURIComponent(workspaceId)}/engine2/api/integration/claude-agent/connect/external`, {
      token, method: "POST", body: { methodID: "claude-login" }, timeoutMs: timeouts.config,
    }),
    removeClaudeAgentConnection: (workspaceId: string, credentialId: string) => requestJson<void>(baseUrl, `/workspace/${encodeURIComponent(workspaceId)}/engine2/api/credential/${encodeURIComponent(credentialId)}`, {
      token, method: "DELETE", timeoutMs: timeouts.config,
    }),
    canSignInToClaudeCode: Boolean(hostToken),
    claudeCodeSignIn: async (action: "start" | "status" | "cancel", options?: { force?: boolean }) => claudeCodeSignInSchema.parse(await requestJson<unknown>(baseUrl, "/claude-code/sign-in", {
      hostToken, method: action === "start" ? "POST" : action === "cancel" ? "DELETE" : "GET", timeoutMs: timeouts.config,
      ...(action === "start" ? { body: { force: options?.force === true } } : {}),
    })),
    token,
    health: () =>
      requestJson<{ ok: boolean; version: string; uptimeMs: number }>(baseUrl, "/health", { token, hostToken, timeoutMs: timeouts.health }),
    runtimeVersions: () =>
      requestJson<JidaiRuntimeSnapshot>(baseUrl, "/runtime/versions", { token, hostToken, timeoutMs: timeouts.status }),
    status: () => requestJson<JidaiServerDiagnostics>(baseUrl, "/status", { token, hostToken, timeoutMs: timeouts.status }),
    diskSpace: () => requestJson<JidaiDiskSpace>(baseUrl, "/disk-space", { token, hostToken, timeoutMs: timeouts.status }),
    capabilities: () => requestJson<JidaiServerCapabilities>(baseUrl, "/capabilities", { token, hostToken, timeoutMs: timeouts.capabilities }),
    rememberFileSend: async (requestId: string) => {
      await requestJson<unknown>(baseUrl, "/experimental/file-send/remember", { token, hostToken, method: "POST", body: { requestId }, timeoutMs: timeouts.config });
    },
    listFileSendGrants: async () => fileSendGrantsSchema.parse(await requestJson<unknown>(baseUrl, "/experimental/file-send/grants", { token, hostToken, timeoutMs: timeouts.config })),
    removeFileSendGrant: async (id: string) => fileSendGrantsSchema.parse(await requestJson<unknown>(baseUrl, `/experimental/file-send/grants/${encodeURIComponent(id)}`, { token, hostToken, method: "DELETE", timeoutMs: timeouts.config })),
    getEngineV2PreviewStatus: async (): Promise<EngineV2PreviewStatus> =>
      parseEngineV2PreviewStatus(await requestJson<unknown>(baseUrl, "/experimental/engine-v2-preview/status", {
        token,
        timeoutMs: timeouts.config,
      })),

    getWorkspaceDefaultModel: async (workspaceId: string): Promise<WorkspaceDefaultModelState> =>
      parseWorkspaceDefaultModelState(await requestJson<unknown>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/default-model`,
        { token, hostToken, timeoutMs: timeouts.config },
      )),
    setWorkspaceDefaultModel: async (workspaceId: string, model: WorkspaceDefaultModelRef | null): Promise<WorkspaceDefaultModelState> =>
      parseWorkspaceDefaultModelState(await requestJson<unknown>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/default-model`,
        { token, hostToken, method: "PUT", body: { model }, timeoutMs: timeouts.config },
      )),
    switchEngine: async (engine: "v1" | "v2"): Promise<EngineV2PreviewStatus> =>
      parseEngineV2PreviewStatus(await requestJson<unknown>(baseUrl, "/experimental/engine-v2-preview", {
        token, method: "PUT", body: { enabled: engine === "v2", chatRouting: engine === "v2" }, timeoutMs: timeouts.config,
      })),
    getEngineActivity: async (): Promise<EngineActivity> =>
      parseEngineActivity(await requestJson<unknown>(baseUrl, "/experimental/engine-v2-preview/activity", {
        token,
        timeoutMs: timeouts.config,
      })),
    setEngineV2PreviewEnabled: async (enabled: boolean): Promise<EngineV2PreviewStatus> =>
      parseEngineV2PreviewStatus(await requestJson<unknown>(baseUrl, "/experimental/engine-v2-preview", {
        token,
        method: "PUT",
        body: { enabled },
        timeoutMs: timeouts.config,
      })),
    setEngineV2PreviewChatRouting: async (chatRouting: boolean): Promise<EngineV2PreviewStatus> =>
      parseEngineV2PreviewStatus(await requestJson<unknown>(baseUrl, "/experimental/engine-v2-preview", {
        token,
        method: "PUT",
        body: { chatRouting },
        timeoutMs: timeouts.config,
      })),
    callExtensionAction: (payload: JidaiExtensionActionCall) =>
      requestJson<JidaiExtensionActionResult>(baseUrl, "/experimental/extensions/call", {
        token,
        hostToken,
        method: "POST",
        body: payload,
        timeoutMs: timeouts.binary,
      }),
    listWorkspaces: () => requestJson<JidaiWorkspaceList>(baseUrl, "/workspaces", { token, hostToken, timeoutMs: timeouts.listWorkspaces }),
    createLocalWorkspace: (payload: { folderPath: string; name: string; preset: string } | { chatHome: true }) =>
      requestJson<WorkspaceList>(baseUrl, "/workspaces/local", {
        token,
        hostToken,
        method: "POST",
        body: payload,
        timeoutMs: timeouts.activateWorkspace,
      }),
    updateWorkspaceDisplayName: (workspaceId: string, displayName: string | null) =>
      requestJson<WorkspaceList>(baseUrl, `/workspaces/${encodeURIComponent(workspaceId)}/display-name`, {
        token,
        hostToken,
        method: "PATCH",
        body: { displayName },
        timeoutMs: timeouts.activateWorkspace,
      }),
    activateWorkspace: (workspaceId: string, options?: { persist?: boolean }) => {
      const query = options?.persist ? "?persist=true" : "";
      return requestJson<{ activeId: string; workspace: JidaiWorkspaceInfo; persisted: boolean }>(
        baseUrl,
        `/workspaces/${encodeURIComponent(workspaceId)}/activate${query}`,
        { token, hostToken, method: "POST", timeoutMs: timeouts.activateWorkspace },
      );
    },
    deleteWorkspace: (workspaceId: string) =>
      requestJson<{ ok: boolean; deleted: boolean; persisted: boolean; activeId: string | null; items: JidaiWorkspaceInfo[]; workspaces?: WorkspaceInfo[] }>(
        baseUrl,
        `/workspaces/${encodeURIComponent(workspaceId)}`,
        { token, hostToken, method: "DELETE", timeoutMs: timeouts.deleteWorkspace },
      ),
    getSessionGroups: (workspaceId: string) =>
      requestJson<{ state: JidaiSessionGroupState; updatedAt: number | null }>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/session-groups`,
        { token, hostToken, timeoutMs: timeouts.sessionRead },
      ),
    putSessionGroups: (workspaceId: string, state: JidaiSessionGroupState) =>
      requestJson<{ state: JidaiSessionGroupState; updatedAt: number }>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/session-groups`,
        { token, hostToken, method: "PUT", body: { state }, timeoutMs: timeouts.config },
      ),
    createSessionGroup: (workspaceId: string, input: { id?: string; label: string }) =>
      requestJson<{ state: JidaiSessionGroupState; updatedAt: number }>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/session-groups`,
        { token, hostToken, method: "POST", body: input, timeoutMs: timeouts.config },
      ),
    reorderSessionGroups: (workspaceId: string, groupIds: string[]) =>
      requestJson<{ state: JidaiSessionGroupState; updatedAt: number }>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/session-groups/reorder`,
        { token, hostToken, method: "PATCH", body: { groupIds }, timeoutMs: timeouts.config },
      ),
    assignSessionGroup: (workspaceId: string, sessionId: string, groupId: string | null) =>
      requestJson<{ state: JidaiSessionGroupState; updatedAt: number }>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/session-groups/assignments/${encodeURIComponent(sessionId)}`,
        { token, hostToken, method: "PATCH", body: { groupId }, timeoutMs: timeouts.config },
      ),
    renameSessionGroup: (workspaceId: string, groupId: string, label: string) =>
      requestJson<{ state: JidaiSessionGroupState; updatedAt: number }>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/session-groups/${encodeURIComponent(groupId)}`,
        { token, hostToken, method: "PATCH", body: { label }, timeoutMs: timeouts.config },
      ),
    removeSessionGroup: (workspaceId: string, groupId: string, destinationGroupId: string | null = null) =>
      requestJson<{ state: JidaiSessionGroupState; updatedAt: number }>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/session-groups/${encodeURIComponent(groupId)}${destinationGroupId ? `?destinationGroupId=${encodeURIComponent(destinationGroupId)}` : ""}`,
        { token, hostToken, method: "DELETE", timeoutMs: timeouts.config },
      ),
    listSessionGroupEvents: (workspaceId: string, options?: { since?: number }) => {
      const query = typeof options?.since === "number" ? `?since=${options.since}` : "";
      return requestJson<{ items: JidaiSessionGroupEvent[]; cursor?: number }>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/session-groups/events${query}`,
        { token, hostToken },
      );
    },
    exportWorkspace: (
      workspaceId: string,
      options?: { sensitiveMode?: JidaiWorkspaceExportSensitiveMode },
    ) => {
      const query = new URLSearchParams();
      if (options?.sensitiveMode) {
        query.set("sensitive", options.sensitiveMode);
      }
      const suffix = query.size ? `?${query.toString()}` : "";
      return requestJson<JidaiWorkspaceExport>(baseUrl, `/workspace/${encodeURIComponent(workspaceId)}/export${suffix}`, {
        token,
        hostToken,
        timeoutMs: timeouts.workspaceExport,
      });
    },
    getConfig: (workspaceId: string) =>
      requestJson<{ engine: Record<string, unknown>; jidai: Record<string, unknown>; updatedAt?: number | null }>(
        baseUrl,
        `/workspace/${workspaceId}/config`,
        { token, hostToken, timeoutMs: timeouts.config },
      ),
    getWorkspaceRunMode: (workspaceId: string) =>
      requestJson<WorkspaceRunModeResponse>(baseUrl, `/workspace/${encodeURIComponent(workspaceId)}/permissions/mode`, {
        token, hostToken, timeoutMs: timeouts.config,
      }),
    setWorkspaceRunMode: (workspaceId: string, mode: WorkspaceRunMode) =>
      requestJson<WorkspaceRunModeUpdate>(baseUrl, `/workspace/${encodeURIComponent(workspaceId)}/permissions/mode`, {
        token, hostToken, method: "PUT", body: { mode }, timeoutMs: 60_000,
      }),
    getEffectivePermissions: (workspaceId: string) =>
      requestJson<JidaiEffectivePermissionsResponse>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/permissions/effective`,
        { token, hostToken, timeoutMs: timeouts.config },
      ),
    listAuthorizedFolders: (workspaceId: string) =>
      requestJson<JidaiAuthorizedFoldersResponse>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/authorized-folders`,
        { token, hostToken, timeoutMs: timeouts.permissionsRead },
      ),
    setAuthorizedFolders: (workspaceId: string, folders: string[]) =>
      requestJson<JidaiAuthorizedFoldersUpdateResponse>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/authorized-folders`,
        {
          token,
          hostToken,
          method: "PUT",
          body: { folders },
          timeoutMs: timeouts.config,
        },
      ),
    /** What the agent was asked to do later or again and again. */
    listLater: async (workspaceId: string) =>
      (await requestJson<{ data: JidaiLater[] }>(baseUrl, `/workspace/${encodeURIComponent(workspaceId)}/engine2/api/experimental/automation`,
        { token, hostToken, timeoutMs: timeouts.permissionsRead })).data,
    changeLater: (workspaceId: string, id: string, what: "pause" | "resume" | "run" | "cancel") =>
      requestJson<unknown>(baseUrl, `/workspace/${encodeURIComponent(workspaceId)}/engine2/api/experimental/automation/${encodeURIComponent(id)}${what === "cancel" ? "" : `/${what}`}`,
        { token, hostToken, method: what === "cancel" ? "DELETE" : "POST" }),
    /** What Jidai knows about the person, and whether it may look into Mail and Calendar of this Mac. */
    personal: () => requestJson<JidaiPersonal>(baseUrl, "/personal", { token, hostToken, timeoutMs: timeouts.permissionsRead }),
    changePersonal: (change: { about?: string; learn?: boolean }) => requestJson<JidaiPersonal>(baseUrl, "/personal", { token, hostToken, method: "PUT", body: change }),
    // macOS asks the person first, and they may take their time.
    connectMacApp: (app: "mail" | "calendar") => requestJson<JidaiPersonal>(baseUrl, `/personal/${app}/connect`, { token, hostToken, method: "POST", timeoutMs: 120_000 }),
    disconnectMacApp: (app: "mail" | "calendar") => requestJson<JidaiPersonal>(baseUrl, `/personal/${app}`, { token, hostToken, method: "DELETE" }),
    /** What the person answered with "always" in this folder. The engine keeps it. */
    listAllowedForGood: async (workspaceId: string) =>
      (await requestJson<{ data: JidaiAllowedForGood[] }>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/engine2/api/permission/saved`,
        { token, hostToken, timeoutMs: timeouts.permissionsRead },
      )).data,
    forgetAllowedForGood: (workspaceId: string, id: string) =>
      requestJson<null>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/engine2/api/permission/saved/${encodeURIComponent(id)}`,
        { token, hostToken, method: "DELETE" },
      ),
    getSandboxSettings: (workspaceId: string) =>
      requestJson<JidaiSandboxSettingsResponse>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/sandbox-settings`,
        { token, hostToken, timeoutMs: timeouts.permissionsRead },
      ),
    setSandboxSettings: (workspaceId: string, body: SandboxSettingsUpdate) =>
      requestJson<JidaiSandboxSettingsResponse>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/sandbox-settings`,
        {
          token,
          hostToken,
          method: "PUT",
          body,
          timeoutMs: timeouts.config,
        },
      ),
    getSandboxStatus: (workspaceId: string) =>
      requestJson<JidaiSandboxStatusResponse>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/sandbox-status`,
        { token, hostToken, timeoutMs: timeouts.permissionsRead },
      ),
    prepareSandbox: (workspaceId: string) =>
      requestJson<JidaiSandboxStatusResponse>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/sandbox-status/prepare`,
        { token, hostToken, method: "POST", timeoutMs: timeouts.config },
      ),
    getRuntimeDisabledProviders: (workspaceId: string) =>
      requestJson<JidaiRuntimeDisabledProvidersResult>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/runtime-config/disabled-providers`,
        { token, hostToken, timeoutMs: timeouts.config },
      ),
    setRuntimeDisabledProviders: (workspaceId: string, providers: string[]) =>
      requestJson<JidaiRuntimeDisabledProvidersResult>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/runtime-config/disabled-providers`,
        {
          token,
          hostToken,
          method: "POST",
          body: { providers },
          timeoutMs: timeouts.config,
        },
      ),
    getRuntimeConfigStatus: (workspaceId: string) =>
      requestJson<JidaiRuntimeConfigStatus>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/runtime-config`,
        { token, hostToken, timeoutMs: timeouts.config },
      ),
    patchConfig: (workspaceId: string, payload: { engine?: Record<string, unknown>; jidai?: Record<string, unknown>; mergeProviderModels?: string[] }) =>
      requestJson<{ updatedAt?: number | null }>(baseUrl, `/workspace/${workspaceId}/config`, {
        token,
        hostToken,
        method: "PATCH",
        body: payload,
      }),
    readEngineConfigFile: (workspaceId: string, scope: "project" | "global" = "project") => {
      const query = `?scope=${scope}`;
      return requestJson<EngineConfigFile>(baseUrl, `/workspace/${encodeURIComponent(workspaceId)}/engine-config${query}`, {
        token,
        hostToken,
      });
    },
    writeEngineConfigFile: (workspaceId: string, scope: "project" | "global", content: string) =>
      requestJson<ExecResult>(baseUrl, `/workspace/${encodeURIComponent(workspaceId)}/engine-config`, {
        token,
        hostToken,
        method: "POST",
        body: { scope, content },
      }),
    listReloadEvents: (workspaceId: string, options?: { since?: number }) => {
      const query = typeof options?.since === "number" ? `?since=${options.since}` : "";
      return requestJson<{ items: JidaiReloadEvent[]; cursor?: number }>(
        baseUrl,
        `/workspace/${workspaceId}/events${query}`,
        { token, hostToken },
      );
    },
    listUiControlPending: (options?: { wait?: boolean; signal?: AbortSignal }) =>
      requestJson<{ items: JidaiUiControlRequest[] }>(
        baseUrl,
        `/experimental/ui-control/pending${options?.wait ? "?wait=1" : ""}`,
        { token, hostToken, timeoutMs: 15_000, signal: options?.signal },
      ),
    replyUiControl: (id: string, result: unknown) =>
      requestJson<{ ok: boolean }>(baseUrl, `/experimental/ui-control/${encodeURIComponent(id)}/reply`, {
        token,
        hostToken,
        method: "POST",
        body: { result },
      }),
    reloadEngine: (workspaceId: string) =>
      requestJson<{ ok: boolean; reloadedAt?: number }>(baseUrl, `/workspace/${workspaceId}/engine/reload`, {
        token,
        hostToken,
        method: "POST",
        timeoutMs: ENGINE_RELOAD_TIMEOUT_MS,
      }),
    listPlugins: (workspaceId: string, options?: { includeGlobal?: boolean }) => {
      const query = options?.includeGlobal ? "?includeGlobal=true" : "";
      return requestJson<{ items: JidaiPluginItem[]; loadOrder: string[] }>(
        baseUrl,
        `/workspace/${workspaceId}/plugins${query}`,
        { token, hostToken },
      );
    },
    addPlugin: (workspaceId: string, spec: string) =>
      requestJson<{ items: JidaiPluginItem[]; loadOrder: string[] }>(
        baseUrl,
        `/workspace/${workspaceId}/plugins`,
        { token, hostToken, method: "POST", body: { spec } },
      ),
    removePlugin: (workspaceId: string, name: string) =>
      requestJson<{ items: JidaiPluginItem[]; loadOrder: string[] }>(
        baseUrl,
        `/workspace/${workspaceId}/plugins/${encodeURIComponent(name)}`,
        { token, hostToken, method: "DELETE" },
      ),
    listSkills: (workspaceId: string, options?: { includeGlobal?: boolean }) => {
      const query = options?.includeGlobal ? "?includeGlobal=true" : "";
      return requestJson<{ items: JidaiSkillItem[] }>(
        baseUrl,
        `/workspace/${workspaceId}/skills${query}`,
        { token, hostToken },
      );
    },
    getSkill: (workspaceId: string, name: string, options?: { includeGlobal?: boolean }) => {
      const query = options?.includeGlobal ? "?includeGlobal=true" : "";
      return requestJson<JidaiSkillContent>(
        baseUrl,
        `/workspace/${workspaceId}/skills/${encodeURIComponent(name)}${query}`,
        { token, hostToken },
      );
    },
    upsertSkill: (workspaceId: string, payload: { name: string; content: string; description?: string }) =>
      requestJson<JidaiSkillItem>(baseUrl, `/workspace/${workspaceId}/skills`, {
        token,
        hostToken,
        method: "POST",
        body: payload,
      }),
    deleteSkill: (workspaceId: string, name: string) =>
      requestJson<{ path: string }>(
        baseUrl,
        `/workspace/${workspaceId}/skills/${encodeURIComponent(name)}`,
        {
          token,
          hostToken,
          method: "DELETE",
        },
      ),
    listMcp: (workspaceId: string) =>
      requestJson<{
        items: JidaiMcpItem[];
        engineSync?: JidaiMcpEngineSync | null;
        managedOAuthState?: JidaiManagedOAuthState | null;
      }>(
        baseUrl,
        `/workspace/${workspaceId}/mcp`,
        { token, hostToken },
      ),
    getMcpStatus: (workspaceId: string) =>
      requestJson<McpStatusMap>(baseUrl, `/workspace/${encodeURIComponent(workspaceId)}/engine1/mcp`, { token, hostToken }),
    getChatEngineMcpCatalog: (workspaceId: string) =>
      requestJson<unknown>(baseUrl, `/workspace/${encodeURIComponent(workspaceId)}/engine2/api/mcp`, { token, hostToken }),
    listMcpApps: (workspaceId: string) =>
      requestJson<{ servers: JidaiMcpAppCatalogServer[] }>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/mcp-apps/list`,
        { token, hostToken, timeoutMs: timeouts.binary },
      ),
    resolveMcpApp: (
      workspaceId: string,
      projectedToolName: string,
      launch?: JidaiMcpAppLaunchReference,
      context?: { sessionId: string | null; readOnly: boolean; engine?: "v1" | "v2" },
      options?: { signal?: AbortSignal },
    ) =>
      requestJson<{ app: JidaiMcpAppResource | null }>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/mcp-apps/resolve`,
        {
          token,
          hostToken,
          method: "POST",
          body: { projectedToolName, ...(launch ? { launch } : {}), ...(context ? { context: { sessionId: context.sessionId, readOnly: context.readOnly, engine: context.engine } } : {}) },
          timeoutMs: timeouts.binary,
          signal: options?.signal,
        },
      ),
    mcpAppSandbox: (app: JidaiMcpAppResource, hostOrigin: string) => mcpAppSandbox(baseUrl, app, hostOrigin),
    callMcpAppTool: (
      workspaceId: string,
      payload: {
        launchId?: string;
        sessionId?: string | null;
        engine?: "v1" | "v2";
        serverName: string;
        name: string;
        resourceUri: string;
        arguments?: Record<string, unknown>;
        approved?: boolean;
        checkOnly?: boolean;
      },
      options?: { signal?: AbortSignal },
    ) => requestJson<JidaiMcpAppToolResult>(
      baseUrl,
      `/workspace/${encodeURIComponent(workspaceId)}/mcp-apps/call`,
      {
        token,
        hostToken,
        method: "POST",
        body: payload,
        timeoutMs: timeouts.binary,
        signal: options?.signal,
      },
    ),
    releaseMcpApp: (workspaceId: string, launchId: string) => requestJson<{ released: boolean }>(
      baseUrl, `/workspace/${encodeURIComponent(workspaceId)}/mcp-apps/release`,
      { token, hostToken, method: "POST", body: { launchId } },
    ),
    runAgentContextDiagnostics: async (
      workspaceId: string,
      input: AgentContextDiagnosticsRequest,
    ): Promise<AgentContextDiagnosticsReport> => {
      const body = agentContextDiagnosticsRequestSchema.parse(input);
      const payload = await requestAgentContextDiagnosticsJson(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/diagnostics/agent-context`,
        {
          token,
          hostToken,
          body,
          timeoutMs: timeouts.diagnostics,
        },
      );
      return agentContextDiagnosticsReportSchema.parse(payload);
    },
    addMcp: (workspaceId: string, payload: { name: string; config: Record<string, unknown> }) =>
      requestJson<{ items: JidaiMcpItem[] }>(baseUrl, `/workspace/${workspaceId}/mcp`, {
        token,
        hostToken,
        method: "POST",
        body: payload,
      }),
    addManagedMcp: (
      workspaceId: string,
      payload: {
        name: string;
        url: string;
        oauth?: {
          applicationType?: "native" | "web";
          requestedScopes?: string[];
          authorizationServerIssuer?: string;
          clientId?: string;
          clientSecret?: string;
        };
      },
    ) =>
      requestJson<JidaiManagedMcpStartResult>(baseUrl, `/workspace/${encodeURIComponent(workspaceId)}/mcp/managed`, {
        token,
        hostToken,
        method: "POST",
        body: payload,
      }),
    getManagedMcp: (workspaceId: string, name: string) =>
      requestJson<JidaiManagedMcpConnection>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/mcp/${encodeURIComponent(name)}/managed`,
        { token, hostToken },
      ),
    connectManagedMcp: (workspaceId: string, name: string) =>
      requestJson<JidaiManagedMcpStartResult>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/mcp/${encodeURIComponent(name)}/managed/connect`,
        { token, hostToken, method: "POST" },
      ),
    removeMcp: (workspaceId: string, name: string) =>
      requestJson<{ items: JidaiMcpItem[] }>(baseUrl, `/workspace/${workspaceId}/mcp/${encodeURIComponent(name)}`, {
        token,
        hostToken,
        method: "DELETE",
      }),
    setMcpEnabled: (workspaceId: string, name: string, enabled: boolean) =>
      requestJson<{ items: JidaiMcpItem[] }>(
        baseUrl,
        `/workspace/${workspaceId}/mcp/${encodeURIComponent(name)}/enabled`,
        {
          token,
          hostToken,
          method: "POST",
          body: { enabled },
        },
      ),

    logoutMcpAuth: (workspaceId: string, name: string) =>
      requestJson<{ ok: true }>(baseUrl, `/workspace/${workspaceId}/mcp/${encodeURIComponent(name)}/auth`, {
        token,
        hostToken,
        method: "DELETE",
      }),

    listCommands: (workspaceId: string, scope: "workspace" | "global" = "workspace") =>
      requestJson<{ items: JidaiCommandItem[] }>(
        baseUrl,
        `/workspace/${workspaceId}/commands?scope=${scope}`,
        { token, hostToken },
      ),
    listAudit: (workspaceId: string, limit = 50) =>
      requestJson<{ items: JidaiAuditEntry[] }>(
        baseUrl,
        `/workspace/${workspaceId}/audit?limit=${limit}`,
        { token, hostToken },
      ),
    upsertCommand: (
      workspaceId: string,
      payload: { name: string; description?: string; template: string; agent?: string; model?: string | null; subtask?: boolean },
    ) =>
      requestJson<{ items: JidaiCommandItem[] }>(baseUrl, `/workspace/${workspaceId}/commands`, {
        token,
        hostToken,
        method: "POST",
        body: payload,
      }),
    deleteCommand: (workspaceId: string, name: string) =>
      requestJson<{ ok: boolean }>(baseUrl, `/workspace/${workspaceId}/commands/${encodeURIComponent(name)}`, {
        token,
        hostToken,
        method: "DELETE",
      }),
    listClaudeCodeSessions: async (workspaceId: string) =>
      claudeImportItemsSchema.parse(
        await requestJson<unknown>(baseUrl, `/workspace/${encodeURIComponent(workspaceId)}/claude-import/code`, { token, hostToken, timeoutMs: 60_000 }),
      ).items,
    importClaudeCodeSessions: async (workspaceId: string, ids: string[]) =>
      claudeImportResultsSchema.parse(
        await requestJson<unknown>(baseUrl, `/workspace/${encodeURIComponent(workspaceId)}/claude-import/code`, {
          token,
          hostToken,
          method: "POST",
          body: { ids },
          timeoutMs: 10 * 60_000,
        }),
      ).results,
    readClaudeExport: async (workspaceId: string, file: File, selection?: { importIds: string[] }) => {
      const form = new FormData();
      form.append("file", file);
      form.append("mode", selection ? "import" : "preview");
      if (selection) form.append("ids", JSON.stringify(selection.importIds));
      const result = await requestUploadRaw(baseUrl, `/workspace/${encodeURIComponent(workspaceId)}/claude-import/export`, {
        token,
        hostToken,
        method: "POST",
        body: form,
        timeoutMs: 10 * 60_000,
      });
      let parsed: unknown = null;
      try { parsed = result.text ? JSON.parse(result.text) : null; } catch { parsed = null; }
      if (!result.ok) {
        const error = z.object({ code: z.string().optional(), message: z.string().optional() }).safeParse(parsed);
        throw new JidaiServerError(
          result.status,
          error.success ? error.data.code ?? "request_failed" : "request_failed",
          error.success && error.data.message ? error.data.message : "This file could not be read.",
        );
      }
      return parsed;
    },
    uploadInbox: async (workspaceId: string, file: File, options?: { path?: string }) => {
      const id = workspaceId.trim();
      if (!id) throw new Error("workspaceId is required");
      if (!file) throw new Error("file is required");
      const uploadPath = `/workspace/${encodeURIComponent(id)}/inbox`;
      const targetPath = options?.path?.trim() || file.name;
      const request = {
        token,
        hostToken,
        method: "POST",
        timeoutMs: Math.max(timeouts.binary, (file.size / UPLOAD_MIN_BYTES_PER_SECOND) * 1000),
      };
      let result = await requestUploadRaw(baseUrl, `${uploadPath}?path=${encodeURIComponent(targetPath)}`, {
        ...request,
        contentType: "application/octet-stream",
        body: file,
      });
      if (result.status === 400 && result.text.includes("Expected multipart/form-data")) {
        const form = new FormData();
        form.append("file", file);
        form.append("path", targetPath);
        result = await requestUploadRaw(baseUrl, uploadPath, { ...request, body: form });
      }

      if (!result.ok) {
        let message = result.text.trim();
        try {
          const json = message ? JSON.parse(message) : null;
          if (json && typeof json.message === "string") {
            message = json.message;
          }
        } catch {
        }
        throw new JidaiServerError(
          result.status,
          "request_failed",
          message || "Shared folder upload failed",
        );
      }

      const body = result.text.trim();
      if (body) {
        try {
          const parsed = JSON.parse(body) as Partial<JidaiInboxUploadResult>;
          if (typeof parsed.path === "string" && parsed.path.trim()) {
            return {
              ok: parsed.ok ?? true,
              path: parsed.path.trim(),
              bytes: typeof parsed.bytes === "number" ? parsed.bytes : file.size,
            } satisfies JidaiInboxUploadResult;
          }
        } catch {
        }
      }

      return {
        ok: true,
        path: options?.path?.trim() || file.name,
        bytes: file.size,
      } satisfies JidaiInboxUploadResult;
    },

    listInbox: (workspaceId: string) =>
      requestJson<JidaiInboxList>(baseUrl, `/workspace/${encodeURIComponent(workspaceId)}/inbox`, {
        token,
        hostToken,
      }),

    downloadInboxItem: (workspaceId: string, inboxId: string) =>
      requestBinary(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/inbox/${encodeURIComponent(inboxId)}`,
        { token, hostToken, timeoutMs: timeouts.binary },
      ),

    readWorkspaceFile: (workspaceId: string, path: string, options?: { sessionId?: string; fileScope?: "workspace" | "conversation" }) =>
      requestJson<JidaiWorkspaceFileContent>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/files/content?path=${encodeURIComponent(path)}${options?.sessionId ? `&session=${encodeURIComponent(options.sessionId)}` : ""}${options?.fileScope ? `&fileScope=${encodeURIComponent(options.fileScope)}` : ""}`,
        { token, hostToken },
      ),

    statWorkspaceFile: (workspaceId: string, path: string) =>
      requestJson<JidaiWorkspaceFileStat>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/files/stat?path=${encodeURIComponent(path)}`,
        { token, hostToken },
      ),

    listWorkspaceFiles: async (workspaceId: string) => {
      const created = await requestJson<{ session: { id: string } }>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/files/sessions`,
        { token, hostToken, method: "POST", body: { write: false } },
      );
      const sessionId = created.session.id;
      try {
        return await requestJson<JidaiWorkspaceCatalog>(
          baseUrl,
          `/files/sessions/${encodeURIComponent(sessionId)}/catalog/snapshot?includeDirs=true&limit=10000&excludeHeavyDirectories=true`,
          { token, hostToken },
        );
      } finally {
        await requestJson<{ ok: boolean }>(baseUrl, `/files/sessions/${encodeURIComponent(sessionId)}`, {
          token,
          hostToken,
          method: "DELETE",
        }).catch(() => undefined);
      }
    },

    writeWorkspaceFile: (
      workspaceId: string,
      payload: { path: string; content: string; baseUpdatedAt?: number | null; force?: boolean; sessionId?: string; fileScope?: "workspace" | "conversation" },
    ) =>
      requestJson<JidaiWorkspaceFileWriteResult>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/files/content`,
        {
          token,
          hostToken,
          method: "POST",
          body: payload,
        },
      ),

    writeWorkspaceBinaryFile: (
      workspaceId: string,
      payload: { path: string; data: ArrayBuffer; baseUpdatedAt?: number | null; force?: boolean; sessionId?: string; fileScope?: "workspace" | "conversation" },
    ) =>
      requestJson<JidaiWorkspaceFileWriteResult>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/files/raw`,
        {
          token,
          hostToken,
          method: "POST",
          body: {
            path: payload.path,
            dataBase64: arrayBufferToBase64(payload.data),
            baseUpdatedAt: payload.baseUpdatedAt,
            force: payload.force,
            sessionId: payload.sessionId,
            fileScope: payload.fileScope,
          },
        },
      ),

    downloadWorkspaceFile: (workspaceId: string, path: string, options?: { sessionId?: string; fileScope?: "workspace" | "conversation" }) =>
      requestBinary(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/files/raw?path=${encodeURIComponent(path)}${options?.sessionId ? `&session=${encodeURIComponent(options.sessionId)}` : ""}${options?.fileScope ? `&fileScope=${encodeURIComponent(options.fileScope)}` : ""}`,
        { token, hostToken, timeoutMs: timeouts.binary },
      ),

    resolveArtifacts: (
      workspaceId: string,
      targets: Array<{
        kind: "file" | "url";
        value: string;
        name?: string;
        preview?: string;
        confidence?: number;
        reason?: string;
        fileScope?: "workspace" | "conversation";
      }>,
      options?: { sessionId?: string; search?: boolean },
    ) =>
      requestJson<{ items: JidaiResolvedArtifactTarget[] }>(
        baseUrl,
        `/workspace/${encodeURIComponent(workspaceId)}/artifacts/resolve`,
        {
          token,
          hostToken,
          method: "POST",
          body: { targets, sessionId: options?.sessionId, ...(options?.search ? { search: true } : {}) },
        },
      ),

    listUserEnvKeys: (options?: { desktopTransport?: "main" }) =>
      requestJson<{ keys: string[] }>(
        baseUrl,
        "/env/keys",
        { token, hostToken, timeoutMs: timeouts.config, desktopTransport: options?.desktopTransport },
      ),

    getUserEnvStatus: (runtimeKey?: string | null) => {
      const params = new URLSearchParams();
      if (runtimeKey?.trim()) params.set("runtimeKey", runtimeKey.trim());
      const query = params.size ? `?${params.toString()}` : "";
      return requestJson<{ runtimeKey: string; pendingChanges: boolean }>(
        baseUrl,
        `/env/status${query}`,
        { token, hostToken, timeoutMs: timeouts.config },
      );
    },

    setUserEnvPendingChanges: (pendingChanges: boolean, runtimeKey?: string | null) =>
      requestJson<{ runtimeKey: string; pendingChanges: boolean }>(baseUrl, "/env/status", {
        token,
        hostToken,
        method: "PUT",
        body: { pendingChanges, runtimeKey: runtimeKey?.trim() || undefined },
        timeoutMs: timeouts.config,
      }),

    listUserEnv: () =>
      requestJson<{ items: JidaiUserEnvItem[] }>(
        baseUrl,
        "/env?includeValues=false",
        { token, hostToken, timeoutMs: timeouts.config },
      ),

    getUserEnv: (key: string) =>
      requestJson<{ item: JidaiUserEnvItem & { value: string } }>(
        baseUrl,
        `/env/${encodeURIComponent(key)}`,
        { token, hostToken, timeoutMs: timeouts.config },
      ),

    upsertUserEnv: (entries: Array<{ key: string; value: string }>) =>
      requestJson<{ ok: true; count: number }>(baseUrl, "/env", {
        token,
        hostToken,
        method: "PUT",
        body: { entries },
        timeoutMs: timeouts.config,
      }),

    deleteUserEnv: (key: string) =>
      requestJson<{ ok: true }>(baseUrl, `/env/${encodeURIComponent(key)}`, {
        token,
        hostToken,
        method: "DELETE",
        timeoutMs: timeouts.config,
      }),

  };
}

export type JidaiLater = {
  id: string;
  name: string;
  status: "active" | "paused" | "done";
  trigger: { type: "at" | "every" | "cron" | "event"; at?: string | number; every?: string | number; cron?: string; tz?: string };
  action: { type: "prompt" | "code" | "shell"; prompt?: string; command?: string };
  nextDueAt?: number;
  lastRunAt?: number;
  lastOutcome?: string;
  runCount: number;
};
export type JidaiPersonal = { about: string; learn: boolean; mail: boolean; calendar: boolean; mac: boolean };
export type JidaiAllowedForGood = { id: string; action: string; resource: string };
export type JidaiServerClient = ReturnType<typeof createJidaiServerClient>;
