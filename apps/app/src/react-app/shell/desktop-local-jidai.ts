import {
  engineInfo,
  engineStart,
  jidaiServerInfo,
  type EngineInfo,
  type JidaiServerInfo,
} from "../../app/lib/desktop";
import {
  readJidaiServerSettings,
  writeJidaiServerSettings,
  type JidaiServerSettings,
} from "../../app/lib/jidai-server";
import { safeStringify } from "../../app/utils";
import { recordInspectorEvent } from "../../app/lib/app-inspector";
import type { BootPhaseId } from "./boot-state";
import { captureOnboardingEvent } from "../../app/lib/analytics";

type LocalWorkspaceLike = {
  id: string;
  name?: string | null;
  displayNameResolved?: string | null;
  path?: string | null;
  workspaceType?: string | null;
};

type EnsureDesktopLocalJidaiOptions = {
  route: "session" | "settings";
  workspace: LocalWorkspaceLike | null | undefined;
  allWorkspaces: LocalWorkspaceLike[];
};

function emitJidaiSettingsChanged() {
  try {
    window.dispatchEvent(new CustomEvent("jidai-server-settings-changed"));
  } catch {
  }
}

export function isReadyLocalJidaiServerInfo(
  info: JidaiServerInfo | null | undefined,
): info is JidaiServerInfo {
  return Boolean(
    info?.running === true &&
      info.baseUrl?.trim() &&
      (info.ownerToken?.trim() || info.clientToken?.trim()),
  );
}

export const LOCAL_JIDAI_READINESS_MAX_ATTEMPTS = 20;
export const LOCAL_JIDAI_READINESS_RETRY_DELAY_MS = 500;

export function jidaiServerSettingsChanged(
  previous: JidaiServerSettings,
  next: JidaiServerSettings,
): boolean {
  return previous.urlOverride !== next.urlOverride
    || previous.portOverride !== next.portOverride
    || previous.token !== next.token
    || previous.hostToken !== next.hostToken;
}

export async function waitForReadyLocalJidaiServerInfo(options?: {
  fetchInfo?: () => Promise<JidaiServerInfo | null>;
  maxAttempts?: number;
  wait?: (delayMs: number) => Promise<void>;
}): Promise<JidaiServerInfo | null> {
  const fetchInfo =
    options?.fetchInfo ?? (() => jidaiServerInfo() as Promise<JidaiServerInfo | null>);
  const maxAttempts = Math.max(1, options?.maxAttempts ?? LOCAL_JIDAI_READINESS_MAX_ATTEMPTS);
  const wait =
    options?.wait ??
    ((delayMs: number) => new Promise<void>((resolve) => window.setTimeout(resolve, delayMs)));

  let lastInfo: JidaiServerInfo | null = null;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (attempt > 0) await wait(LOCAL_JIDAI_READINESS_RETRY_DELAY_MS);
    lastInfo = await fetchInfo().catch(() => null);
    if (isReadyLocalJidaiServerInfo(lastInfo)) return lastInfo;
  }
  return lastInfo;
}

export type DesktopLocalReconnectInput = {
  desktopRuntime: boolean;
  bootPhase: BootPhaseId;
  bootRouteReady: boolean;
  routeLoading: boolean;
  hasClient: boolean;
  connectionPending: boolean;
  workspaceType: string | null | undefined;
};

export function shouldAttemptDesktopLocalReconnect(input: DesktopLocalReconnectInput): boolean {
  if (!input.desktopRuntime) return false;
  const bootSettled =
    input.bootPhase === "ready" ||
    input.bootPhase === "error" ||
    (input.bootPhase === "idle" && input.bootRouteReady);
  if (!bootSettled) return false;
  if (input.routeLoading) return false;
  if (input.hasClient && !input.connectionPending) return false;
  return input.workspaceType === "local";
}

function describeError(error: unknown) {
  if (error instanceof Error) return error.message;
  const serialized = safeStringify(error);
  return serialized && serialized !== "{}" ? serialized : "Unknown error";
}

export async function ensureDesktopLocalJidaiConnection(
  options: EnsureDesktopLocalJidaiOptions,
) {
  const workspace = options.workspace;
  const workspaceRoot = workspace?.path?.trim() ?? "";
  if (!workspace || workspace.workspaceType !== "local" || !workspaceRoot) {
    return null;
  }

  const workspacePaths = Array.from(
    new Set(
      options.allWorkspaces.flatMap((item) => {
        const path = item.workspaceType === "local" ? item.path?.trim() ?? "" : "";
        return path ? [path] : [];
      }),
    ),
  );
  if (!workspacePaths.includes(workspaceRoot)) {
    workspacePaths.unshift(workspaceRoot);
  }

  recordInspectorEvent("route.local_jidai.ensure.start", {
    route: options.route,
    workspaceId: workspace.id,
    workspaceRoot,
  });

  try {
    const engine = await engineInfo().catch(() => null) as EngineInfo | null;
    let startedEngine = false;
    if (!engine?.running || !engine.baseUrl) {
      captureOnboardingEvent("onboarding_engine_start_requested");
      try {
        await engineStart(workspaceRoot, {
          runtime: "direct",
          workspacePaths,
        });
      } catch (error) {
        captureOnboardingEvent("onboarding_engine_failed", { reason: "start_failed" });
        throw error;
      }
      startedEngine = true;
    }

    const info = await waitForReadyLocalJidaiServerInfo();
    if (!isReadyLocalJidaiServerInfo(info) || !info.baseUrl) {
      captureOnboardingEvent("onboarding_engine_failed", { reason: "readiness_timeout" });
      throw new Error("Jidai server did not become ready after activation.");
    }

    const previousSettings = readJidaiServerSettings();
    const nextSettings = writeJidaiServerSettings({
      urlOverride: info.baseUrl,
      token: info.ownerToken?.trim() || info.clientToken?.trim() || undefined,
      hostToken: info.hostToken?.trim() || undefined,
      portOverride: info.port ?? undefined,
    });
    if (startedEngine || jidaiServerSettingsChanged(previousSettings, nextSettings)) {
      emitJidaiSettingsChanged();
    }

    recordInspectorEvent("route.local_jidai.ensure.success", {
      route: options.route,
      workspaceId: workspace.id,
      workspaceRoot,
      baseUrl: info.baseUrl,
    });

    captureOnboardingEvent("onboarding_engine_ready", { started_engine: startedEngine });
    return info;
  } catch (error) {
    const message = describeError(error);
    console.error(`[${options.route}-route] local workspace reconnect failed`, error);
    recordInspectorEvent("route.local_jidai.ensure.error", {
      route: options.route,
      workspaceId: workspace.id,
      workspaceRoot,
      message,
    });
    throw new Error(message);
  }
}
