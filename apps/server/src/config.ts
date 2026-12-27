import { dirname, resolve } from "node:path";
import { jidaiServerConfigPath } from "@jidai/paths";
import type { ApprovalMode, ApprovalConfig, ServerConfig, WorkspaceConfig, LogFormat } from "./types.js";
import { buildWorkspaceInfos, hasExternalEngine } from "./workspaces.js";
import { parseList, readJsonFile, shortId } from "./utils.js";

export interface CliArgs {
  configPath?: string;
  host?: string;
  port?: number;
  token?: string;
  hostToken?: string;
  approvalMode?: ApprovalMode;
  approvalTimeoutMs?: number;
  engineUrl?: string;
  engineDirectory?: string;
  engineUsername?: string;
  enginePassword?: string;
  workspaces: string[];
  corsOrigins?: string[];
  allowedHosts?: string[];
  readOnly?: boolean;
  verbose?: boolean;
  logFormat?: LogFormat;
  logRequests?: boolean;
  version?: boolean;
  help?: boolean;
  web?: boolean;
  open?: boolean;
  bootstrapToken?: boolean;
}

interface FileConfig {
  host?: string;
  port?: number;
  token?: string;
  hostToken?: string;
  approval?: Partial<ApprovalConfig>;
  workspaces?: WorkspaceConfig[];
  corsOrigins?: string[];
  allowedHosts?: string[];
  authorizedRoots?: string[];
  readOnly?: boolean;
  engineUrl?: string;
  engineDirectory?: string;
  engineUsername?: string;
  enginePassword?: string;
  logFormat?: LogFormat;
  logRequests?: boolean;
}

const DEFAULT_PORT = 8787;
const DEFAULT_HOST = "127.0.0.1";
const DEFAULT_TIMEOUT_MS = 30000;
const DEFAULT_LOG_FORMAT: LogFormat = "pretty";
const DEFAULT_LOG_REQUESTS = true;

function normalizeLogFormat(value: string | undefined): LogFormat | undefined {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase();
  if (normalized === "json") return "json";
  if (normalized === "pretty" || normalized === "text" || normalized === "human") return "pretty";
  return undefined;
}

function parseBoolean(value: string | undefined): boolean | undefined {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return true;
  if (["false", "0", "no", "off"].includes(normalized)) return false;
  return undefined;
}

export function parseCliArgs(argv: string[]): CliArgs {
  const args: CliArgs = { workspaces: [] };
  if (argv[0] === "web") {
    args.web = true;
    argv = argv.slice(1);
  }
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (!value) continue;
    if (value === "--open") {
      args.open = true;
      continue;
    }
    if (value === "--no-bootstrap-token") {
      args.bootstrapToken = false;
      continue;
    }
    if (value === "--help" || value === "-h") {
      args.help = true;
      continue;
    }
    if (value === "--version") {
      args.version = true;
      continue;
    }
    if (value === "--verbose") {
      args.verbose = true;
      continue;
    }
    if (value === "--log-format") {
      args.logFormat = argv[index + 1] as LogFormat | undefined;
      index += 1;
      continue;
    }
    if (value === "--log-requests") {
      args.logRequests = true;
      continue;
    }
    if (value === "--no-log-requests") {
      args.logRequests = false;
      continue;
    }
    if (value === "--config") {
      args.configPath = argv[index + 1];
      index += 1;
      continue;
    }
    if (value === "--host") {
      args.host = argv[index + 1];
      index += 1;
      continue;
    }
    if (value === "--port") {
      const port = Number(argv[index + 1]);
      if (!Number.isNaN(port)) args.port = port;
      index += 1;
      continue;
    }
    if (value === "--token") {
      args.token = argv[index + 1];
      index += 1;
      continue;
    }
    if (value === "--host-token") {
      args.hostToken = argv[index + 1];
      index += 1;
      continue;
    }
    if (value === "--approval") {
      const mode = argv[index + 1] as ApprovalMode | undefined;
      if (mode === "manual" || mode === "auto") args.approvalMode = mode;
      index += 1;
      continue;
    }
    if (value === "--approval-timeout") {
      const timeout = Number(argv[index + 1]);
      if (!Number.isNaN(timeout)) args.approvalTimeoutMs = timeout;
      index += 1;
      continue;
    }
    if (value === "--engine-base-url") {
      args.engineUrl = argv[index + 1];
      index += 1;
      continue;
    }
    if (value === "--engine-directory") {
      args.engineDirectory = argv[index + 1];
      index += 1;
      continue;
    }
    if (value === "--engine-username") {
      args.engineUsername = argv[index + 1];
      index += 1;
      continue;
    }
    if (value === "--engine-password") {
      args.enginePassword = argv[index + 1];
      index += 1;
      continue;
    }
    if (value === "--workspace") {
      const path = argv[index + 1];
      if (path) args.workspaces.push(path);
      index += 1;
      continue;
    }
    if (value === "--cors") {
      args.corsOrigins = parseList(argv[index + 1]);
      index += 1;
      continue;
    }
    if (value === "--allowed-hosts") {
      args.allowedHosts = parseList(argv[index + 1]);
      index += 1;
      continue;
    }
    if (value === "--read-only") {
      args.readOnly = true;
      continue;
    }
  }
  return args;
}

export function printHelp(): void {
  const message = [
    "jidai-server [web] [options]",
    "",
    "Commands:",
    "  login                    Sign the running desktop in by approving a code on Den.",
    "    --force                Replace an existing desktop sign-in",
    "    --base-url <URL>       Den web origin (optional)",
    "    --api-base-url <URL>   Den API origin (optional)",
    "  web                      Serve the Jidai web UI + API on one origin with a",
    "                           managed engine (downloaded on first run).",
    "                           Defaults: --host 127.0.0.1, --approval auto, workspace = cwd,",
    "                           answering only loopback, IP and --host names.",
    "    --open                 Open the browser once listening",
    "    --no-bootstrap-token   Require pasting the client token instead of auto sign-in",
    "",
    "Options:",
    "  --config <path>          Path to server.json",
    "  --host <host>            Hostname (default 127.0.0.1)",
    "  --port <port>            Port (default 8787)",
    "  --token <token>          Client bearer token",
    "  --host-token <token>     Host approval token",
    "  --approval <mode>        manual | auto",
    "  --approval-timeout <ms>  Approval timeout",
    "  --engine-base-url <url> engine base URL to share",
    "  --engine-directory <path> engine workspace directory to share",
    "  --engine-username <user> engine server username",
    "  --engine-password <pass> engine server password",
    "  --workspace <path>       Workspace root (repeatable)",
    "  --cors <origins>          Comma-separated origins or *",
    "  --allowed-hosts <names>  Comma-separated extra host names to answer (e.g. behind a proxy) or *",
    "  --read-only              Disable writes",
    "  --log-format <format>     Log output format: pretty | json",
    "  --log-requests           Log incoming requests (default: true)",
    "  --no-log-requests        Disable request logging",
    "  --verbose                Print resolved config",
    "  --version                Show version",
  ].join("\n");
  console.log(message);
}

async function loadFileConfig(configPath: string): Promise<FileConfig> {
  const parsed = await readJsonFile<FileConfig>(configPath);
  return parsed ?? {};
}

export async function resolveServerConfig(cli: CliArgs): Promise<ServerConfig> {
  const configPath = cli.configPath ?? jidaiServerConfigPath();
  const fileConfig = await loadFileConfig(configPath);
  const configDir = dirname(configPath);

  const envWorkspaces = parseList(process.env.JIDAI_WORKSPACES);
  let workspaceConfigs: WorkspaceConfig[] =
    cli.workspaces.length > 0
      ? cli.workspaces.map((path) => ({ path }))
      : envWorkspaces.length > 0
        ? envWorkspaces.map((path) => ({ path }))
        : fileConfig.workspaces ?? [];

  const envEngineBaseUrl = process.env.JIDAI_ENGINE_BASE_URL;
  const envEngineDirectory = process.env.JIDAI_ENGINE_DIRECTORY;
  const envEngineUsername = process.env.JIDAI_ENGINE_USERNAME;
  const envEnginePassword = process.env.JIDAI_ENGINE_PASSWORD;
  const engineUrl = cli.engineUrl ?? envEngineBaseUrl ?? fileConfig.engineUrl;
  const engineDirectory = cli.engineDirectory ?? envEngineDirectory ?? fileConfig.engineDirectory;
  const engineUsername = cli.engineUsername ?? envEngineUsername ?? fileConfig.engineUsername;
  const enginePassword = cli.enginePassword ?? envEnginePassword ?? fileConfig.enginePassword;

  if (workspaceConfigs.length > 0 && (engineUrl || engineDirectory || engineUsername || enginePassword)) {
    const allowDirectoryOverride = workspaceConfigs.length === 1 && engineDirectory;
    workspaceConfigs = workspaceConfigs.map((workspace, index) => {
      const nextDirectory =
        workspace.directory ?? (allowDirectoryOverride && index === 0 ? engineDirectory : undefined);
      return {
        ...workspace,
        baseUrl: workspace.baseUrl ?? engineUrl,
        directory: nextDirectory,
        engineUsername: workspace.engineUsername ?? engineUsername,
        enginePassword: workspace.enginePassword ?? enginePassword,
      };
    });
  }

  const workspaces = buildWorkspaceInfos(workspaceConfigs, configDir);

  const tokenFromEnv = process.env.JIDAI_TOKEN;
  const hostTokenFromEnv = process.env.JIDAI_HOST_TOKEN;

  const token = cli.token ?? tokenFromEnv ?? fileConfig.token ?? shortId();
  const hostToken = cli.hostToken ?? hostTokenFromEnv ?? fileConfig.hostToken ?? shortId();

  const tokenSource: ServerConfig["tokenSource"] = cli.token
    ? "cli"
    : tokenFromEnv
      ? "env"
      : fileConfig.token
        ? "file"
        : "generated";

  const hostTokenSource: ServerConfig["hostTokenSource"] = cli.hostToken
    ? "cli"
    : hostTokenFromEnv
      ? "env"
      : fileConfig.hostToken
        ? "file"
        : "generated";

  const approvalMode =
    cli.approvalMode ??
    (process.env.JIDAI_APPROVAL_MODE as ApprovalMode | undefined) ??
    fileConfig.approval?.mode ??
    "manual";

  const approvalTimeoutMs =
    cli.approvalTimeoutMs ??
    (process.env.JIDAI_APPROVAL_TIMEOUT_MS ? Number(process.env.JIDAI_APPROVAL_TIMEOUT_MS) : undefined) ??
    fileConfig.approval?.timeoutMs ??
    DEFAULT_TIMEOUT_MS;

  const approval: ApprovalConfig = {
    mode: approvalMode === "auto" ? "auto" : "manual",
    timeoutMs: Number.isNaN(approvalTimeoutMs) ? DEFAULT_TIMEOUT_MS : approvalTimeoutMs,
  };

  const envCorsOrigins = process.env.JIDAI_CORS_ORIGINS;
  const parsedEnvCors = envCorsOrigins ? parseList(envCorsOrigins) : null;
  const corsOrigins = cli.corsOrigins ?? parsedEnvCors ?? fileConfig.corsOrigins ?? ["*"];
  const envAllowedHosts = process.env.JIDAI_ALLOWED_HOSTS;
  const parsedEnvAllowedHosts = envAllowedHosts ? parseList(envAllowedHosts) : null;
  const allowedHosts = cli.allowedHosts ?? parsedEnvAllowedHosts ?? fileConfig.allowedHosts ?? (cli.web ? [] : undefined);

  const envReadOnly = process.env.JIDAI_READONLY;
  const parsedReadOnly = envReadOnly
    ? ["true", "1", "yes"].includes(envReadOnly.toLowerCase())
    : undefined;
  const readOnly = cli.readOnly ?? parsedReadOnly ?? fileConfig.readOnly ?? false;

  const envLogFormat = process.env.JIDAI_LOG_FORMAT;
  const logFormat =
    cli.logFormat ??
    normalizeLogFormat(envLogFormat) ??
    normalizeLogFormat(fileConfig.logFormat) ??
    DEFAULT_LOG_FORMAT;

  const envLogRequests = parseBoolean(process.env.JIDAI_LOG_REQUESTS);
  const logRequests = cli.logRequests ?? envLogRequests ?? fileConfig.logRequests ?? DEFAULT_LOG_REQUESTS;

  const authorizedRoots =
    fileConfig.authorizedRoots?.length
      ? fileConfig.authorizedRoots.map((root) => resolve(configDir, root))
      : workspaces.map((workspace) => workspace.path);

  const host = cli.host ?? process.env.JIDAI_HOST ?? fileConfig.host ?? DEFAULT_HOST;
  const port = cli.port ?? (process.env.JIDAI_PORT ? Number(process.env.JIDAI_PORT) : undefined) ?? fileConfig.port ?? DEFAULT_PORT;

  return {
    host,
    port: Number.isNaN(port) ? DEFAULT_PORT : port,
    token,
    hostToken,
    configPath,
    engineUrl,
    externalEngine: hasExternalEngine({ engineUrl, workspaces }),
    engineDirectory,
    engineUsername,
    enginePassword,
    approval,
    corsOrigins,
    ...(allowedHosts ? { allowedHosts } : {}),
    workspaces,
    authorizedRoots,
    readOnly,
    startedAt: Date.now(),
    tokenSource,
    hostTokenSource,
    logFormat,
    logRequests,
    ...(process.env.JIDAI_FRESH_INSTALL_ENGINE === "v2" ? { freshInstallEngine: "v2" } : {}),
    engineAutoUpgrade: process.env.JIDAI_ENGINE_AUTO_UPGRADE !== "0",
  };
}
