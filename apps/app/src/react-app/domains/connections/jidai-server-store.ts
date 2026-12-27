import { useSyncExternalStore } from "react";

import { t } from "../../../i18n";
import type { StartupPreference } from "../../../app/types";
import { isDesktopRuntime } from "../../../app/utils";
import {
  jidaiServerInfo,
  jidaiServerRestart,
  type JidaiServerInfo,
} from "../../../app/lib/desktop";
import {
  clearJidaiServerSettings,
  createJidaiServerClient,
  isLoopbackJidaiServerUrl,
  normalizeJidaiServerUrl,
  readJidaiServerSettings,
  writeJidaiServerSettings,
  type JidaiAuditEntry,
  type JidaiServerCapabilities,
  type JidaiServerClient,
  type JidaiServerDiagnostics,
  type JidaiServerError,
  type JidaiServerSettings,
  type JidaiServerStatus,
} from "../../../app/lib/jidai-server";

type SetStateAction<T> = T | ((current: T) => T);

export type JidaiServerStoreSnapshot = {
  jidaiServerSettings: JidaiServerSettings;
  jidaiServerUrl: string;
  jidaiServerBaseUrl: string;
  jidaiServerAuth: { token?: string; hostToken?: string };
  jidaiServerClient: JidaiServerClient | null;
  jidaiServerStatus: JidaiServerStatus;
  jidaiServerCapabilities: JidaiServerCapabilities | null;
  jidaiServerReady: boolean;
  jidaiServerWorkspaceReady: boolean;
  resolvedJidaiCapabilities: JidaiServerCapabilities | null;
  jidaiServerCanWriteSkills: boolean;
  jidaiServerCanWritePlugins: boolean;
  jidaiServerHostInfo: JidaiServerInfo | null;
  jidaiServerDiagnostics: JidaiServerDiagnostics | null;
  jidaiReconnectBusy: boolean;
  jidaiAuditEntries: JidaiAuditEntry[];
  jidaiAuditStatus: "idle" | "loading" | "error";
  jidaiAuditError: string | null;
  devtoolsWorkspaceId: string | null;
};

export type JidaiServerStore = ReturnType<typeof createJidaiServerStore>;

type CreateJidaiServerStoreOptions = {
  startupPreference: () => StartupPreference | null;
  documentVisible: () => boolean;
  developerMode: () => boolean;
  runtimeWorkspaceId: () => string | null;
};

type MutableState = {
  jidaiServerSettings: JidaiServerSettings;
  jidaiServerUrl: string;
  jidaiServerStatus: JidaiServerStatus;
  jidaiServerCapabilities: JidaiServerCapabilities | null;
  jidaiServerCheckedAt: number | null;
  jidaiServerHostInfo: JidaiServerInfo | null;
  jidaiServerHostInfoReady: boolean;
  jidaiServerDiagnostics: JidaiServerDiagnostics | null;
  jidaiReconnectBusy: boolean;
  jidaiAuditEntries: JidaiAuditEntry[];
  jidaiAuditStatus: "idle" | "loading" | "error";
  jidaiAuditError: string | null;
  devtoolsWorkspaceId: string | null;
};

const applyStateAction = <T,>(current: T, next: SetStateAction<T>) =>
  typeof next === "function" ? (next as (value: T) => T)(current) : next;

function sameJidaiServerSnapshot(
  current: JidaiServerStoreSnapshot,
  next: JidaiServerStoreSnapshot,
): boolean {
  return (
    current.jidaiServerSettings === next.jidaiServerSettings &&
    current.jidaiServerUrl === next.jidaiServerUrl &&
    current.jidaiServerBaseUrl === next.jidaiServerBaseUrl &&
    current.jidaiServerAuth.token === next.jidaiServerAuth.token &&
    current.jidaiServerAuth.hostToken === next.jidaiServerAuth.hostToken &&
    current.jidaiServerClient === next.jidaiServerClient &&
    current.jidaiServerStatus === next.jidaiServerStatus &&
    current.jidaiServerCapabilities === next.jidaiServerCapabilities &&
    current.jidaiServerReady === next.jidaiServerReady &&
    current.jidaiServerWorkspaceReady === next.jidaiServerWorkspaceReady &&
    current.resolvedJidaiCapabilities === next.resolvedJidaiCapabilities &&
    current.jidaiServerCanWriteSkills === next.jidaiServerCanWriteSkills &&
    current.jidaiServerCanWritePlugins === next.jidaiServerCanWritePlugins &&
    current.jidaiServerHostInfo === next.jidaiServerHostInfo &&
    current.jidaiServerDiagnostics === next.jidaiServerDiagnostics &&
    current.jidaiReconnectBusy === next.jidaiReconnectBusy &&
    current.jidaiAuditEntries === next.jidaiAuditEntries &&
    current.jidaiAuditStatus === next.jidaiAuditStatus &&
    current.jidaiAuditError === next.jidaiAuditError &&
    current.devtoolsWorkspaceId === next.devtoolsWorkspaceId
  );
}

export function createJidaiServerStore(options: CreateJidaiServerStoreOptions) {
  const bootStartedAt = Date.now();
  const listeners = new Set<() => void>();
  const intervals = new Map<string, number>();

  let clientCacheKey = "";
  let clientCacheValue: JidaiServerClient | null = null;
  let started = false;
  let disposed = false;
  let healthTimeoutId: number | null = null;
  let healthBusy = false;
  let healthDelayMs = 10_000;
  let consecutiveHealthFailures = 0;
  let visibilityChangeHandler: (() => void) | null = null;
  let snapshot: JidaiServerStoreSnapshot | undefined;

  let state: MutableState = {
    jidaiServerSettings: readJidaiServerSettings(),
    jidaiServerUrl: "",
    jidaiServerStatus: "disconnected",
    jidaiServerCapabilities: null,
    jidaiServerCheckedAt: null,
    jidaiServerHostInfo: null,
    jidaiServerHostInfoReady: !isDesktopRuntime(),
    jidaiServerDiagnostics: null,
    jidaiReconnectBusy: false,
    jidaiAuditEntries: [],
    jidaiAuditStatus: "idle",
    jidaiAuditError: null,
    devtoolsWorkspaceId: null,
  };

  const emitChange = () => {
    for (const listener of listeners) listener();
  };

  const getBaseUrl = () => {

    const pref = options.startupPreference();
    const hostInfo = state.jidaiServerHostInfo;
    const settingsUrl = normalizeJidaiServerUrl(state.jidaiServerSettings.urlOverride ?? "") ?? "";

    if (pref === "local") return hostInfo?.baseUrl ?? "";
    if (pref === "server" && settingsUrl && isLoopbackJidaiServerUrl(settingsUrl) && hostInfo?.baseUrl) {
      return hostInfo.baseUrl;
    }
    if (pref === "server") return settingsUrl;
    return hostInfo?.baseUrl ?? settingsUrl;
  };

  const getAuth = () => {

    const pref = options.startupPreference();
    const hostInfo = state.jidaiServerHostInfo;
    const settingsUrl = normalizeJidaiServerUrl(state.jidaiServerSettings.urlOverride ?? "") ?? "";
    const settingsToken = state.jidaiServerSettings.token?.trim() ?? "";
    const settingsHostToken = state.jidaiServerSettings.hostToken?.trim() ?? "";
    const clientToken = hostInfo?.clientToken?.trim() ?? "";
    const hostToken = hostInfo?.hostToken?.trim() ?? "";

    if (pref === "local") {
      return { token: clientToken || undefined, hostToken: hostToken || undefined };
    }
    if (pref === "server" && settingsUrl && isLoopbackJidaiServerUrl(settingsUrl) && hostInfo?.baseUrl) {
      return {
        token: clientToken || settingsToken || undefined,
        hostToken: hostToken || settingsHostToken || undefined,
      };
    }
    if (pref === "server") {
      return {
        token: settingsToken || undefined,
        hostToken: settingsUrl && isLoopbackJidaiServerUrl(settingsUrl) ? settingsHostToken || undefined : undefined,
      };
    }
    if (hostInfo?.baseUrl) {
      return { token: clientToken || undefined, hostToken: hostToken || undefined };
    }
    return {
      token: settingsToken || undefined,
      hostToken: settingsUrl && isLoopbackJidaiServerUrl(settingsUrl) ? settingsHostToken || undefined : undefined,
    };
  };

  const getClient = () => {
    const baseUrl = getBaseUrl().trim();
    if (!baseUrl) {
      clientCacheKey = "";
      clientCacheValue = null;
      return null;
    }

    const auth = getAuth();
    const key = `${baseUrl}::${auth.token ?? ""}::${auth.hostToken ?? ""}`;
    if (key !== clientCacheKey) {
      clientCacheKey = key;
      clientCacheValue = createJidaiServerClient({
        baseUrl,
        token: auth.token,
        hostToken: auth.hostToken,
      });
    }
    return clientCacheValue;
  };

  const refreshSnapshot = (): boolean => {
    const jidaiServerBaseUrl = getBaseUrl().trim();
    const jidaiServerAuth = getAuth();
    const jidaiServerClient = getClient();
    const jidaiServerReady = state.jidaiServerStatus === "connected";
    const jidaiServerWorkspaceReady = Boolean(options.runtimeWorkspaceId());
    const resolvedJidaiCapabilities = state.jidaiServerCapabilities;

    const pref = options.startupPreference();
    const info = state.jidaiServerHostInfo;
    const hostUrl = info?.baseUrl ?? "";
    const settingsUrl = normalizeJidaiServerUrl(state.jidaiServerSettings.urlOverride ?? "") ?? "";

    let jidaiServerUrl = hostUrl || settingsUrl;
    if (pref === "local") jidaiServerUrl = hostUrl;
    if (pref === "server") jidaiServerUrl = settingsUrl;
    state.jidaiServerUrl = jidaiServerUrl;

    const nextSnapshot: JidaiServerStoreSnapshot = {
      jidaiServerSettings: state.jidaiServerSettings,
      jidaiServerUrl,
      jidaiServerBaseUrl,
      jidaiServerAuth,
      jidaiServerClient,
      jidaiServerStatus: state.jidaiServerStatus,
      jidaiServerCapabilities: state.jidaiServerCapabilities,
      jidaiServerReady,
      jidaiServerWorkspaceReady,
      resolvedJidaiCapabilities,
      jidaiServerCanWriteSkills:
        jidaiServerReady &&
        (resolvedJidaiCapabilities?.skills?.write ?? false),
      jidaiServerCanWritePlugins:
        jidaiServerReady &&
        (resolvedJidaiCapabilities?.plugins?.write ?? false),
      jidaiServerHostInfo: state.jidaiServerHostInfo,
      jidaiServerDiagnostics: state.jidaiServerDiagnostics,
      jidaiReconnectBusy: state.jidaiReconnectBusy,
      jidaiAuditEntries: state.jidaiAuditEntries,
      jidaiAuditStatus: state.jidaiAuditStatus,
      jidaiAuditError: state.jidaiAuditError,
      devtoolsWorkspaceId: state.devtoolsWorkspaceId,
    };
    if (snapshot && sameJidaiServerSnapshot(snapshot, nextSnapshot)) return false;
    snapshot = nextSnapshot;
    return true;
  };

  const mutateState = (updater: (current: MutableState) => MutableState) => {
    state = updater(state);
    if (refreshSnapshot()) emitChange();
  };

  const setStateField = <K extends keyof MutableState>(key: K, value: MutableState[K]) => {
    if (Object.is(state[key], value)) return;
    mutateState((current) => ({ ...current, [key]: value }));
  };

  const setJidaiServerSettings = (next: SetStateAction<JidaiServerSettings>) => {
    const resolved = applyStateAction(state.jidaiServerSettings, next);
    mutateState((current) => ({ ...current, jidaiServerSettings: resolved }));
    queueHealthCheck(0);
  };

  const updateJidaiServerSettings = (next: JidaiServerSettings) => {
    const stored = writeJidaiServerSettings(next);
    mutateState((current) => ({ ...current, jidaiServerSettings: stored }));
    queueHealthCheck(0);
  };

  const resetJidaiServerSettings = () => {
    clearJidaiServerSettings();
    mutateState((current) => ({ ...current, jidaiServerSettings: {} }));
    queueHealthCheck(0);
  };

  const shouldWaitForLocalHostInfo = () =>
    isDesktopRuntime() &&
    options.startupPreference() !== "server" &&
    !state.jidaiServerHostInfoReady;

  const shouldRetryStartupCheck = (status: JidaiServerStatus) =>
    status !== "connected" &&
    isDesktopRuntime() &&
    options.startupPreference() !== "server" &&
    Date.now() - bootStartedAt < 5_000;

  const checkJidaiServer = async (url: string, token?: string, hostToken?: string) => {
    const client = createJidaiServerClient({ baseUrl: url, token, hostToken });
    try {
      await client.health();
    } catch (error) {
      const resolved = error as JidaiServerError | Error;
      if ("status" in resolved && (resolved.status === 401 || resolved.status === 403)) {
        return { status: "limited" as JidaiServerStatus, capabilities: null };
      }
      return { status: "disconnected" as JidaiServerStatus, capabilities: null };
    }

    if (!token) {
      return { status: "limited" as JidaiServerStatus, capabilities: null };
    }

    try {
      const capabilities = await client.capabilities();
      return { status: "connected" as JidaiServerStatus, capabilities };
    } catch (error) {
      const resolved = error as JidaiServerError | Error;
      if ("status" in resolved && (resolved.status === 401 || resolved.status === 403)) {
        return { status: "limited" as JidaiServerStatus, capabilities: null };
      }
      return { status: "disconnected" as JidaiServerStatus, capabilities: null };
    }
  };

  const clearHealthTimeout = () => {
    if (healthTimeoutId !== null) {
      window.clearTimeout(healthTimeoutId);
      healthTimeoutId = null;
    }
  };

  const queueHealthCheck = (delayMs: number) => {
    if (disposed || typeof window === "undefined") return;
    clearHealthTimeout();
    healthTimeoutId = window.setTimeout(() => {
      healthTimeoutId = null;
      void runHealthCheck();
    }, Math.max(0, delayMs));
  };

  const runHealthCheck = async () => {
    if (disposed || typeof window === "undefined") return;
    if (!options.documentVisible()) {
      queueHealthCheck(healthDelayMs);
      return;
    }
    if (shouldWaitForLocalHostInfo()) {
      queueHealthCheck(250);
      return;
    }
    if (healthBusy) return;

    const url = getBaseUrl().trim();
    const auth = getAuth();
    if (!url) {
      consecutiveHealthFailures = 0;
      mutateState((current) => ({
        ...current,
        jidaiServerStatus: "disconnected",
        jidaiServerCapabilities: null,
        jidaiServerCheckedAt: Date.now(),
      }));
      return;
    }

    healthBusy = true;
    try {
      let result = await checkJidaiServer(url, auth.token, auth.hostToken);

      if (shouldRetryStartupCheck(result.status)) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, 250));
        if (disposed) return;

        try {
          const info = await jidaiServerInfo() as JidaiServerInfo;
          if (disposed) return;

          mutateState((current) => ({
            ...current,
            jidaiServerHostInfo: info,
            jidaiServerHostInfoReady: true,
          }));

          const retryUrl = info.baseUrl?.trim() ?? "";
          const retryToken = info.clientToken?.trim() || undefined;
          const retryHostToken = info.hostToken?.trim() || undefined;
          if (retryUrl) {
            result = await checkJidaiServer(retryUrl, retryToken, retryHostToken);
          }
        } catch {
        }
      }

      if (disposed) return;
      const previousStatus = state.jidaiServerStatus;
      const previousCapabilities = state.jidaiServerCapabilities;
      const healthy = result.status === "connected" || result.status === "limited";
      if (healthy) {
        consecutiveHealthFailures = 0;
        healthDelayMs = 10_000;
      } else {
        consecutiveHealthFailures += 1;
        healthDelayMs = Math.min(healthDelayMs * 2, 60_000);
      }

      const preservePrevious =
        !healthy &&
        consecutiveHealthFailures < 3 &&
        (previousStatus === "connected" || previousStatus === "limited");

      mutateState((current) => ({
        ...current,
        jidaiServerStatus: preservePrevious ? previousStatus : result.status,
        jidaiServerCapabilities: preservePrevious ? previousCapabilities : result.capabilities,
        jidaiServerCheckedAt: Date.now(),
      }));
    } catch {
      healthDelayMs = Math.min(healthDelayMs * 2, 60_000);
      mutateState((current) => ({
        ...current,
        jidaiServerCheckedAt: Date.now(),
      }));
    } finally {
      healthBusy = false;
      if (!disposed) queueHealthCheck(healthDelayMs);
    }
  };

  const syncFromOptions = () => {
    if (refreshSnapshot()) emitChange();

    if (!isDesktopRuntime()) return;
    const port = state.jidaiServerHostInfo?.port;
    if (!port) return;
    if (state.jidaiServerSettings.portOverride === port) return;

    updateJidaiServerSettings({
      ...state.jidaiServerSettings,
      portOverride: port,
    });
  };

  const startInterval = (key: string, fn: () => void, ms: number) => {
    if (typeof window === "undefined") return;
    if (intervals.has(key)) return;
    intervals.set(key, window.setInterval(fn, ms));
  };

  const stopInterval = (key: string) => {
    const id = intervals.get(key);
    if (id === undefined) return;
    window.clearInterval(id);
    intervals.delete(key);
  };

  const start = () => {
    if (typeof window === "undefined") return;
    if (started) return;
    disposed = false;
    started = true;

    syncFromOptions();
    queueHealthCheck(0);
    visibilityChangeHandler = () => {
      if (!options.documentVisible()) return;
      consecutiveHealthFailures = 0;
      queueHealthCheck(0);
    };
    window.addEventListener("visibilitychange", visibilityChangeHandler);

    const refreshHostInfo = () => {
      if (!isDesktopRuntime()) return;
      if (!options.documentVisible()) return;
      void (async () => {
        try {
          const info = await jidaiServerInfo() as JidaiServerInfo;
          if (disposed) return;
          mutateState((current) => ({
            ...current,
            jidaiServerHostInfo: info,
            jidaiServerHostInfoReady: true,
          }));
        } catch {
          if (disposed) return;
          mutateState((current) => ({
            ...current,
            jidaiServerHostInfo: null,
            jidaiServerHostInfoReady: true,
          }));
        }
      })();
    };
    refreshHostInfo();
    startInterval("hostInfo", refreshHostInfo, 10_000);

    const refreshDiagnostics = () => {
      if (!options.documentVisible()) return;
      if (!options.developerMode()) {
        setStateField("jidaiServerDiagnostics", null);
        return;
      }

      const client = getClient();
      if (!client || state.jidaiServerStatus === "disconnected") {
        setStateField("jidaiServerDiagnostics", null);
        return;
      }

      void (async () => {
        try {
          const status = await client.status();
          if (!disposed) setStateField("jidaiServerDiagnostics", status);
        } catch {
          if (!disposed) setStateField("jidaiServerDiagnostics", null);
        }
      })();
    };
    refreshDiagnostics();
    startInterval("diagnostics", refreshDiagnostics, 10_000);

    const refreshDevtoolsWorkspace = () => {
      if (!options.documentVisible()) return;
      if (!options.developerMode()) {
        setStateField("devtoolsWorkspaceId", null);
        return;
      }

      const client = getClient();
      if (!client) {
        setStateField("devtoolsWorkspaceId", null);
        return;
      }

      void (async () => {
        try {
          const response = await client.listWorkspaces();
          if (disposed) return;
          const items = Array.isArray(response.items) ? response.items : [];
          const activeMatch = response.activeId
            ? items.find((item) => item.id === response.activeId)
            : null;
          setStateField("devtoolsWorkspaceId", activeMatch?.id ?? items[0]?.id ?? null);
        } catch {
          if (!disposed) setStateField("devtoolsWorkspaceId", null);
        }
      })();
    };
    refreshDevtoolsWorkspace();
    startInterval("devtoolsWorkspace", refreshDevtoolsWorkspace, 20_000);

    const refreshAudit = () => {
      if (!options.documentVisible()) return;
      if (!options.developerMode()) {
        mutateState((current) => ({
          ...current,
          jidaiAuditEntries: [],
          jidaiAuditStatus: "idle",
          jidaiAuditError: null,
        }));
        return;
      }

      const client = getClient();
      const workspaceId = state.devtoolsWorkspaceId;
      if (!client || !workspaceId) {
        mutateState((current) => ({
          ...current,
          jidaiAuditEntries: [],
          jidaiAuditStatus: "idle",
          jidaiAuditError: null,
        }));
        return;
      }

      mutateState((current) => ({
        ...current,
        jidaiAuditStatus: "loading",
        jidaiAuditError: null,
      }));

      void (async () => {
        try {
          const result = await client.listAudit(workspaceId, 50);
          if (disposed) return;
          mutateState((current) => ({
            ...current,
            jidaiAuditEntries: Array.isArray(result.items) ? result.items : [],
            jidaiAuditStatus: "idle",
          }));
        } catch (error) {
          if (disposed) return;
          mutateState((current) => ({
            ...current,
            jidaiAuditEntries: [],
            jidaiAuditStatus: "error",
            jidaiAuditError:
              error instanceof Error
                ? error.message
                : t("app.error_audit_load"),
          }));
        }
      })();
    };
    refreshAudit();
    startInterval("audit", refreshAudit, 15_000);
  };

  const dispose = () => {
    disposed = true;
    started = false;
    clearHealthTimeout();
    if (visibilityChangeHandler && typeof window !== "undefined") {
      window.removeEventListener("visibilitychange", visibilityChangeHandler);
      visibilityChangeHandler = null;
    }
    for (const key of [...intervals.keys()]) stopInterval(key);
  };

  const testJidaiServerConnection = async (next: JidaiServerSettings) => {
    const derived = normalizeJidaiServerUrl(next.urlOverride ?? "");
    if (!derived) {
      mutateState((current) => ({
        ...current,
        jidaiServerStatus: "disconnected",
        jidaiServerCapabilities: null,
        jidaiServerCheckedAt: Date.now(),
      }));
      return false;
    }

    const result = await checkJidaiServer(derived, next.token);
    consecutiveHealthFailures = result.status === "disconnected" ? consecutiveHealthFailures + 1 : 0;
    mutateState((current) => ({
      ...current,
      jidaiServerStatus: result.status,
      jidaiServerCapabilities: result.capabilities,
      jidaiServerCheckedAt: Date.now(),
    }));

    return result.status === "connected" || result.status === "limited";
  };

  const reconnectJidaiServer = async () => {
    if (state.jidaiReconnectBusy) return false;
    setStateField("jidaiReconnectBusy", true);

    try {
      let hostInfo = state.jidaiServerHostInfo;
      if (isDesktopRuntime()) {
        try {
          hostInfo = await jidaiServerInfo() as JidaiServerInfo;
          mutateState((current) => ({ ...current, jidaiServerHostInfo: hostInfo }));
        } catch {
          hostInfo = null;
          setStateField("jidaiServerHostInfo", null);
        }
      }

      if (hostInfo?.clientToken?.trim() && options.startupPreference() !== "server") {
        const liveToken = hostInfo.clientToken.trim();
        const liveHostToken = hostInfo.hostToken?.trim() ?? "";
        const settings = state.jidaiServerSettings;
        if (
          (settings.token?.trim() ?? "") !== liveToken ||
          (settings.hostToken?.trim() ?? "") !== liveHostToken
        ) {
          updateJidaiServerSettings({
            ...settings,
            token: liveToken,
            hostToken: liveHostToken || undefined,
          });
        }
      }

      const url = getBaseUrl().trim();
      const auth = getAuth();
      if (!url) {
        mutateState((current) => ({
          ...current,
          jidaiServerStatus: "disconnected",
          jidaiServerCapabilities: null,
          jidaiServerCheckedAt: Date.now(),
        }));
        return false;
      }

      const result = await checkJidaiServer(url, auth.token, auth.hostToken);
      mutateState((current) => ({
        ...current,
        jidaiServerStatus: result.status,
        jidaiServerCapabilities: result.capabilities,
        jidaiServerCheckedAt: Date.now(),
      }));
      return result.status === "connected" || result.status === "limited";
    } finally {
      setStateField("jidaiReconnectBusy", false);
    }
  };

  async function ensureLocalJidaiServerClient(): Promise<JidaiServerClient | null> {
    const healthyClientFromInfo = async (
      info: JidaiServerInfo | null,
    ): Promise<JidaiServerClient | null> => {
      const baseUrl = info?.baseUrl?.trim() ?? "";
      const token = info?.clientToken?.trim() ?? "";
      if (!baseUrl || !token) return null;
      const candidate = createJidaiServerClient({
        baseUrl,
        token,
        hostToken: info?.hostToken?.trim() || undefined,
      });
      try {
        await candidate.health();
      } catch {
        return null;
      }
      return candidate;
    };

    const cached = await healthyClientFromInfo(state.jidaiServerHostInfo);
    if (cached) {
      if (options.startupPreference() !== "server") {
        await reconnectJidaiServer();
      }
      return cached;
    }

    if (!isDesktopRuntime()) return null;

    let hostInfo: JidaiServerInfo | null = null;
    try {
      hostInfo = await jidaiServerInfo() as JidaiServerInfo;
      mutateState((current) => ({
        ...current,
        jidaiServerHostInfo: hostInfo,
        jidaiServerHostInfoReady: true,
      }));
    } catch {
      hostInfo = null;
    }
    const live = await healthyClientFromInfo(hostInfo);
    if (live) {
      if (options.startupPreference() !== "server") {
        await reconnectJidaiServer();
      }
      return live;
    }

    try {
      hostInfo = await jidaiServerRestart({ diagnosticsCause: "connection-recovery" }) as JidaiServerInfo;
      mutateState((current) => ({ ...current, jidaiServerHostInfo: hostInfo }));
    } catch {
      return null;
    }

    const baseUrl = hostInfo?.baseUrl?.trim() ?? "";
    const token = hostInfo?.clientToken?.trim() ?? "";
    const hostToken = hostInfo?.hostToken?.trim() ?? "";
    if (!baseUrl || !token) return null;

    if (options.startupPreference() !== "server") {
      await reconnectJidaiServer();
    }

    return createJidaiServerClient({
      baseUrl,
      token,
      hostToken: hostToken || undefined,
    });
  }

  refreshSnapshot();

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  const getSnapshot = () => {
    if (!snapshot) throw new Error("Jidai server snapshot was not initialized.");
    return snapshot;
  };

  return {
    subscribe,
    getSnapshot,
    start,
    dispose,
    syncFromOptions,
    setJidaiServerSettings,
    updateJidaiServerSettings,
    resetJidaiServerSettings,
    checkJidaiServer,
    testJidaiServerConnection,
    reconnectJidaiServer,
    ensureLocalJidaiServerClient,
  };
}

export function useJidaiServerStoreSnapshot(store: JidaiServerStore) {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
