/** @jsxImportSource react */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  appBuildInfo as appBuildInfoCmd,
  engineInfo as engineInfoCmd,
  engineStart as engineStartCmd,
  getDesktopBootstrapConfig,
  debugDesktopBootstrapConfig,
  nukeJidaiAndEngineConfigPreview,
  nukeJidaiAndEngineConfigAndExit,
  openDesktopUrl,
  jidaiServerInfo as jidaiServerInfoCmd,
  jidaiServerRestart as jidaiServerRestartCmd,
  pickFile,
  revealDesktopItemInDir,
  resetJidaiState,
  updaterEnvironment as updaterEnvironmentCmd,
  workspaceBootstrap as workspaceBootstrapCmd,
  type AppBuildInfo,
  type DesktopBootstrapConfig,
  type EngineInfo,
  type NukeManifestPreview,
  type JidaiServerInfo,
} from "../../../../app/lib/desktop";
import {
  ELECTRON_ALPHA_RELEASE_PAGE_URL,
  type ElectronAlphaArtifact,
} from "../../../../app/lib/electron-alpha";
import { downloadTextAsFile } from "../../../../app/lib/download";

import {
  writeJidaiServerSettings,
  type JidaiRuntimeConfigStatus,
} from "../../../../app/lib/jidai-server";
import {
  clearStartupPreference,
  isDesktopRuntime,
  isElectronRuntime,
  isMacPlatform,
  safeStringify,
} from "../../../../app/utils";
import { t } from "../../../../i18n";
import type { DebugViewProps } from "../pages/debug-view";
import type { ReleaseChannel } from "../../../../app/types";
import type { JidaiServerStore, JidaiServerStoreSnapshot } from "../../connections/jidai-server-store";

type DebugViewModelProps = Omit<DebugViewProps, "agentContextDiagnostics">;

const STARTUP_PREFERENCE_KEY = "jidai.startupPreference";
const ENGINE_SOURCE_KEY = "jidai.engineSource";
const ENGINE_CUSTOM_BIN_KEY = "jidai.engineCustomBinPath";
const ENGINE_ENABLE_EXA_KEY = "jidai.engineEnableExa";
const NUKE_CONFIRMATION_WORD = "NUKE";

type ResetModalMode = "onboarding" | "all";

const ONBOARDING_LOCAL_STORAGE_KEYS = [
  "jidai.acknowledgedProviders",
  "jidai.orgOnboardingSeen",
  "jidai.reloadAfterOrgOnboarding",
  "jidai.seenProviderIds",
];

type UseDebugViewModelOptions = {
  developerMode: boolean;
  jidaiServerStore: JidaiServerStore;
  jidaiServerSnapshot: JidaiServerStoreSnapshot;
  runtimeWorkspaceId: string | null;
  selectedWorkspaceRoot: string;
  setRouteError: (value: string | null) => void;
};

function readStoredString(key: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  try {
    return window.localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStoredString(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
  }
}

function clearStoredString(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
  }
}

function clearJidaiLocalStorageForReset(mode: ResetModalMode): void {
  if (typeof window === "undefined") return;
  try {
    if (mode === "all") {
      window.localStorage.clear();
      return;
    }
    for (const key of ONBOARDING_LOCAL_STORAGE_KEYS) {
      window.localStorage.removeItem(key);
    }
    const raw = window.localStorage.getItem("jidai.preferences");
    if (raw) {
      const prefs = JSON.parse(raw);
      prefs.hasCompletedOnboarding = false;
      window.localStorage.setItem("jidai.preferences", JSON.stringify(prefs));
    }
  } catch {
  }
}

async function revokeDenSessionBeforeNuke(): Promise<void> {
}

function readEngineSource(): "path" | "sidecar" | "custom" {
  const raw = readStoredString(ENGINE_SOURCE_KEY, "sidecar");
  return raw === "path" || raw === "sidecar" || raw === "custom" ? raw : "sidecar";
}

function readEngineEnableExa(): boolean {
  return readStoredString(ENGINE_ENABLE_EXA_KEY, "1") === "1";
}

function statusPill(
  running: boolean,
  connectedLabel?: string,
  disconnectedLabel?: string,
): { label: string; className: string } {
  return running
    ? {
        label: connectedLabel ?? t("status.connected"),
        className: "border-green-7/30 bg-green-7/10 text-green-11",
      }
    : {
        label: disconnectedLabel ?? t("status.disconnected_label"),
        className: "border-gray-7/30 bg-gray-4/50 text-gray-11",
      };
}

function auditStatusPill(status: "idle" | "loading" | "error"): {
  label: string;
  className: string;
} {
  if (status === "loading") {
    return {
      label: t("settings.loading"),
      className: "border-blue-7/30 bg-blue-7/10 text-blue-11",
    };
  }
  if (status === "error") {
    return {
      label: t("settings.error"),
      className: "border-red-7/30 bg-red-7/10 text-red-11",
    };
  }
  return {
    label: t("settings.idle"),
    className: "border-gray-7/30 bg-gray-4/50 text-gray-11",
  };
}

function describeEngine(info: EngineInfo | null) {
  const running = Boolean(info?.running);
  return {
    ...statusPill(running),
    lines: [
      t("settings.debug_base_url", { url: info?.baseUrl ?? "—" }),
      t("settings.debug_runtime", { runtime: info?.runtime ?? "—" }),
      t("settings.debug_pid", { pid: info?.pid ? String(info.pid) : "—" }),
      t("settings.debug_hostname", { hostname: info?.hostname ?? "—" }),
      t("settings.debug_port", { port: info?.port ? String(info.port) : "—" }),
    ],
    stdout: info?.lastStdout ?? null,
    stderr: info?.lastStderr ?? null,
    execution: info?.execution ?? null,
    error: null as string | null,
  };
}

function describeJidaiServer(info: JidaiServerInfo | null) {
  const running = Boolean(info?.running);
  return {
    ...statusPill(running),
    lines: [
      t("settings.debug_base_url", { url: info?.baseUrl ?? "—" }),
      t("settings.debug_log_file", { path: info?.logFilePath ?? "—" }),
      t("settings.debug_pid", { pid: info?.pid ? String(info.pid) : "—" }),
    ],
    stdout: info?.lastStdout ?? null,
    stderr: info?.lastStderr ?? null,
    execution: info?.managedEngineExecution ?? null,
    error: null as string | null,
  };
}

function describeEngineConnect(engine: EngineInfo | null) {
  const running = Boolean(engine?.baseUrl);
  return {
    ...statusPill(running),
    lines: [
      t("settings.debug_base_url", { url: engine?.baseUrl ?? "—" }),
      t("settings.debug_project_dir", { path: engine?.projectDir ?? "—" }),
      t("settings.debug_runtime", { runtime: engine?.runtime ?? "—" }),
    ],
    metricsLines: [] as string[],
    error: null as string | null,
  };
}

export function useDebugViewModel(options: UseDebugViewModelOptions) {
  const {
    developerMode,
    jidaiServerStore,
    jidaiServerSnapshot,
    runtimeWorkspaceId,
    selectedWorkspaceRoot,
    setRouteError,
  } = options;

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const [engineInfoState, setEngineInfoState] = useState<EngineInfo | null>(null);
  const [appBuild, setAppBuild] = useState<AppBuildInfo | null>(null);
  const [bootstrapPrepared, setBootstrapPrepared] = useState<DesktopBootstrapConfig["prepared"]>(null);
  const [bootstrapConfigDebug, setBootstrapConfigDebug] = useState<unknown>(null);
  const [runtimeConfigStatus, setRuntimeConfigStatus] = useState<JidaiRuntimeConfigStatus | null>(null);
  const [runtimeConfigStatusError, setRuntimeConfigStatusError] = useState<string | null>(null);
  const [runtimeDebugStatus, setRuntimeDebugStatus] = useState<string | null>(null);
  const [engineRestarting, setEngineRestarting] = useState(false);
  const [jidaiServerRestarting, setJidaiServerRestarting] = useState(false);
  const [engineServiceStatus, setEngineServiceStatus] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [jidaiServiceStatus, setJidaiServiceStatus] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [engineLogStatus, setEngineLogStatus] = useState<string | null>(null);
  const [jidaiLogStatus, setJidaiLogStatus] = useState<string | null>(null);
  const [serviceRestartError, setServiceRestartError] = useState<string | null>(null);
  const [resetModalBusy, setResetModalBusy] = useState(false);
  const [nukeConfigBusy, setNukeConfigBusy] = useState(false);
  const [nukeConfigStatus, setNukeConfigStatus] = useState<string | null>(null);
  const [nukePreviewBusy, setNukePreviewBusy] = useState(false);
  const [nukeDialogOpen, setNukeDialogOpen] = useState(false);
  const [nukeConfirmationText, setNukeConfirmationText] = useState("");
  const [nukeDeleteBootstrap, setNukeDeleteBootstrap] = useState(false);
  const [nukeManifestPreview, setNukeManifestPreview] = useState<NukeManifestPreview | null>(null);
  const [engineSource, setEngineSourceState] = useState<"path" | "sidecar" | "custom">(readEngineSource);
  const [engineCustomBinPath, setEngineCustomBinPath] = useState<string>(() =>
    readStoredString(ENGINE_CUSTOM_BIN_KEY, ""),
  );
  const [developerLog, setDeveloperLog] = useState<string[]>([]);
  const [developerLogStatus, setDeveloperLogStatus] = useState<string | null>(null);
  const [electronMigrationUrl, setElectronMigrationUrl] = useState("");
  const [electronMigrationSha256, setElectronMigrationSha256] = useState("");
  const [electronMigrationSha512, setElectronMigrationSha512] = useState("");
  const [electronMigrationArtifact, setElectronMigrationArtifact] = useState<ElectronAlphaArtifact | null>(null);
  const [electronMigrationBusy] = useState(false);
  const [electronMigrationStatus, setElectronMigrationStatus] = useState<string | null>(null);
  const [electronAlphaUpdaterBusy, setElectronAlphaUpdaterBusy] = useState(false);
  const [electronAlphaUpdaterStatus, setElectronAlphaUpdaterStatus] = useState<string | null>(null);
  const [electronAlphaUpdaterChannel, setElectronAlphaUpdaterChannel] = useState<ReleaseChannel>("stable");

  const refreshEngineInfo = useCallback(async () => {
    if (!isDesktopRuntime()) return;
    try {
      const info = await engineInfoCmd() as EngineInfo | null;
      setEngineInfoState(info);
    } catch {
      setEngineInfoState(null);
    }
  }, []);

  useEffect(() => {
    if (!developerMode) return;
    void (async () => {
      if (!isDesktopRuntime()) return;
      try {
        const build = await appBuildInfoCmd() as AppBuildInfo | null;
        setAppBuild(build);
      } catch {
        setAppBuild(null);
      }
    })();
  }, [developerMode]);

  useEffect(() => {
    if (!developerMode) return;
    void refreshEngineInfo();
    const interval = window.setInterval(() => {
      void refreshEngineInfo();
    }, 10_000);
    return () => window.clearInterval(interval);
  }, [developerMode, refreshEngineInfo]);

  useEffect(() => {
    if (!developerMode || !isDesktopRuntime()) return;
    let cancelled = false;
    void getDesktopBootstrapConfig()
      .then((config) => {
        if (!cancelled) setBootstrapPrepared(config.prepared ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [developerMode]);

  useEffect(() => {
    if (!developerMode) return;
    const client = jidaiServerSnapshot.jidaiServerClient;
    const workspaceId = runtimeWorkspaceId?.trim();
    if (!client || !workspaceId) {
      setRuntimeConfigStatus(null);
      setRuntimeConfigStatusError(null);
      return;
    }
    let cancelled = false;
    void client.getRuntimeConfigStatus(workspaceId)
      .then((status) => {
        if (!cancelled) {
          setRuntimeConfigStatus(status);
          setRuntimeConfigStatusError(null);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setRuntimeConfigStatus(null);
          setRuntimeConfigStatusError(error instanceof Error ? error.message : safeStringify(error));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [developerMode, jidaiServerSnapshot.jidaiServerClient, runtimeWorkspaceId]);

  useEffect(() => {
    if (!developerMode || !isDesktopRuntime()) return;
    let cancelled = false;
    void debugDesktopBootstrapConfig()
      .then((config) => {
        if (!cancelled) setBootstrapConfigDebug(config);
      })
      .catch((error) => {
        if (!cancelled) {
          setBootstrapConfigDebug({
            error: error instanceof Error ? error.message : safeStringify(error),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [developerMode]);

  const pushDeveloperLog = useCallback((message: string) => {
    const timestamp = new Date().toISOString();
    setDeveloperLog((current) => {
      const next = [...current, `${timestamp} ${message}`];
      return next.length > 500 ? next.slice(next.length - 500) : next;
    });
  }, []);

  const runtimeSummary = useMemo(
    () => ({
      appVersionLabel: appBuild?.version ?? "—",
      appCommitLabel: appBuild?.gitSha ?? "—",
      engineVersionLabel: engineInfoState?.baseUrl ? "managed" : "—",
      jidaiServerVersionLabel: jidaiServerSnapshot.jidaiServerDiagnostics?.version ?? "—",
    }),
    [
      appBuild?.gitSha,
      appBuild?.version,
      engineInfoState?.baseUrl,
      jidaiServerSnapshot.jidaiServerDiagnostics?.version,
    ],
  );

  const runtimeDebugReport = useMemo(() => {
    return {
      collectedAt: new Date().toISOString(),
      app: appBuild ?? null,
      engine: engineInfoState,
      jidaiServer: {
        hostInfo: jidaiServerSnapshot.jidaiServerHostInfo,
        diagnostics: jidaiServerSnapshot.jidaiServerDiagnostics,
        capabilities: jidaiServerSnapshot.jidaiServerCapabilities,
        settings: jidaiServerSnapshot.jidaiServerSettings,
        status: jidaiServerSnapshot.jidaiServerStatus,
        url: jidaiServerSnapshot.jidaiServerUrl,
      },
      runtimeWorkspaceId,
      selectedWorkspaceRoot,
      bootstrap: bootstrapPrepared ? { prepared: bootstrapPrepared } : null,
    };
  }, [
    appBuild,
    bootstrapPrepared,
    engineInfoState,
    jidaiServerSnapshot.jidaiServerCapabilities,
    jidaiServerSnapshot.jidaiServerDiagnostics,
    jidaiServerSnapshot.jidaiServerHostInfo,
    jidaiServerSnapshot.jidaiServerSettings,
    jidaiServerSnapshot.jidaiServerStatus,
    jidaiServerSnapshot.jidaiServerUrl,
    runtimeWorkspaceId,
    selectedWorkspaceRoot,
  ]);

  const runtimeDebugReportJson = useMemo(
    () => safeStringify(runtimeDebugReport),
    [runtimeDebugReport],
  );
  const bootstrapConfigDebugJson = useMemo(
    () => safeStringify(bootstrapConfigDebug),
    [bootstrapConfigDebug],
  );

  const engineCard = useMemo(() => describeEngine(engineInfoState), [engineInfoState]);
  const jidaiCard = useMemo(
    () => describeJidaiServer(jidaiServerSnapshot.jidaiServerHostInfo),
    [jidaiServerSnapshot.jidaiServerHostInfo],
  );
  const engineConnectCard = useMemo(
    () => describeEngineConnect(engineInfoState),
    [engineInfoState],
  );

  const onCopyRuntimeDebugReport = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(runtimeDebugReportJson);
      setRuntimeDebugStatus(t("settings.copied_debug_report"));
    } catch (error) {
      setRuntimeDebugStatus(error instanceof Error ? error.message : safeStringify(error));
    }
  }, [runtimeDebugReportJson]);

  const onExportRuntimeDebugReport = useCallback(async () => {
    try {
      downloadTextAsFile(
        `jidai-runtime-${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
        runtimeDebugReportJson,
        "application/json",
      );
      setRuntimeDebugStatus(t("settings.exported_debug_report"));
    } catch (error) {
      setRuntimeDebugStatus(error instanceof Error ? error.message : safeStringify(error));
    }
  }, [runtimeDebugReportJson]);

  const onClearDeveloperLog = useCallback(() => {
    setDeveloperLog([]);
    setDeveloperLogStatus("Cleared developer log.");
  }, []);

  const onCopyDeveloperLog = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(developerLog.join("\n"));
      setDeveloperLogStatus("Copied developer log to clipboard.");
    } catch (error) {
      setDeveloperLogStatus(error instanceof Error ? error.message : safeStringify(error));
    }
  }, [developerLog]);

  const onExportDeveloperLog = useCallback(async () => {
    try {
      downloadTextAsFile(
        `jidai-developer-${new Date().toISOString().replace(/[:.]/g, "-")}.log`,
        developerLog.join("\n"),
        "text/plain",
      );
      setDeveloperLogStatus("Exported developer log.");
    } catch (error) {
      setDeveloperLogStatus(error instanceof Error ? error.message : safeStringify(error));
    }
  }, [developerLog]);

  const onOpenElectronPreviewRelease = useCallback(async () => {
    try {
      await openDesktopUrl(ELECTRON_ALPHA_RELEASE_PAGE_URL);
      setElectronMigrationStatus("Opened the rolling Electron alpha release. Download links live there after dev builds finish.");
    } catch (error) {
      setElectronMigrationStatus(error instanceof Error ? error.message : safeStringify(error));
    }
  }, []);

  const onSetElectronMigrationUrl = useCallback((value: string) => {
    setElectronMigrationUrl(value);
    setElectronMigrationArtifact(null);
  }, []);

  const onSetElectronMigrationSha512 = useCallback((value: string) => {
    setElectronMigrationSha512(value);
    setElectronMigrationArtifact(null);
  }, []);

  const electronMigrationArtifactLabel = useMemo(() => {
    if (!electronMigrationArtifact) return null;
    return `Resolved v${electronMigrationArtifact.version} (${electronMigrationArtifact.arch}) · ${electronMigrationArtifact.path}`;
  }, [electronMigrationArtifact]);

  const onResolveElectronAlphaArtifact = useCallback(async () => {
    setElectronMigrationStatus("Tauri → Electron migration controls were removed after Electron became the desktop runtime.");
  }, []);

  const onRevealElectronMigrationBackup = useCallback(async () => {
    if (!isElectronRuntime()) {
      setElectronMigrationStatus("Migration backup reveal is available only in the desktop app.");
      return;
    }
    try {
      const env = await updaterEnvironmentCmd() as { appBundlePath?: string };
      const appBundlePath = env.appBundlePath?.trim();
      if (!appBundlePath) {
        setElectronMigrationStatus("Could not resolve the current Jidai.app bundle path.");
        return;
      }
      await revealDesktopItemInDir(`${appBundlePath}.migrate-bak`);
      setElectronMigrationStatus("Requested Finder reveal for Jidai.app.migrate-bak. The backup exists after an install handoff completes.");
    } catch (error) {
      setElectronMigrationStatus(error instanceof Error ? error.message : safeStringify(error));
    }
  }, []);

  const onPrepareElectronMigrationSnapshot = useCallback(async () => {
    setElectronMigrationStatus("Tauri migration snapshots are no longer available because Tauri has been removed.");
  }, []);

  const onInstallElectronPreviewFromTauri = useCallback(async () => {
    setElectronMigrationStatus("Tauri → Electron install handoff is no longer available because Electron is now the desktop runtime.");
  }, []);

  useEffect(() => {
    if (!developerMode || !isElectronRuntime()) return;
    const bridge = window.__JIDAI_ELECTRON__?.updater;
    if (!bridge?.getChannel) return;
    let cancelled = false;
    void bridge.getChannel()
      .then((state) => {
        if (cancelled) return;
        setElectronAlphaUpdaterChannel(state.channel ?? "stable");
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [developerMode]);

  const onSetElectronAlphaUpdaterChannel = useCallback(async (channel: ReleaseChannel) => {
    if (!isElectronRuntime()) {
      setElectronAlphaUpdaterStatus("Electron updater channels are available only in the Electron desktop app.");
      return;
    }
    if (channel === "alpha" && !isMacPlatform()) {
      setElectronAlphaUpdaterStatus("Electron alpha updates are macOS-only for now.");
      return;
    }
    const bridge = window.__JIDAI_ELECTRON__?.updater;
    if (!bridge?.setChannel) {
      setElectronAlphaUpdaterStatus("Electron updater bridge is unavailable.");
      return;
    }
    setElectronAlphaUpdaterBusy(true);
    setElectronAlphaUpdaterStatus(null);
    try {
      const state = await bridge.setChannel(channel);
      if (state.managed) {
        setElectronAlphaUpdaterStatus(t("settings.updates_managed_by_it"));
        return;
      }
      setElectronAlphaUpdaterChannel(state.channel ?? channel);
      setElectronAlphaUpdaterStatus(
        `Subscribed Electron updater to ${state.channel ?? channel} (${state.feedUrl}).`,
      );
      pushDeveloperLog(`set Electron updater channel=${state.channel ?? channel}`);
    } catch (error) {
      setElectronAlphaUpdaterStatus(error instanceof Error ? error.message : safeStringify(error));
    } finally {
      setElectronAlphaUpdaterBusy(false);
    }
  }, [pushDeveloperLog]);

  const onCheckElectronAlphaUpdates = useCallback(async () => {
    if (!isElectronRuntime()) {
      setElectronAlphaUpdaterStatus("Electron update checks are available only in the Electron desktop app.");
      return;
    }
    const bridge = window.__JIDAI_ELECTRON__?.updater;
    if (!bridge?.check) {
      setElectronAlphaUpdaterStatus("Electron updater bridge is unavailable.");
      return;
    }
    setElectronAlphaUpdaterBusy(true);
    setElectronAlphaUpdaterStatus(null);
    try {
      const result = await bridge.check();
      if (result.channel) setElectronAlphaUpdaterChannel(result.channel);
      if (result.managed || result.reason === "managed") {
        setElectronAlphaUpdaterStatus(t("settings.updates_managed_by_it"));
        return;
      }
      if (result.reason === "unavailable") {
        setElectronAlphaUpdaterStatus("Electron updater is available only in packaged Electron builds.");
        return;
      }
      if (result.unsupportedOs) {
        setElectronAlphaUpdaterStatus(t("settings.update_unsupported_os"));
        return;
      }
      if (result.reason) {
        setElectronAlphaUpdaterStatus(result.reason);
        return;
      }
      setElectronAlphaUpdaterStatus(
        result.available
          ? `Update available: v${result.latestVersion ?? "unknown"} on ${result.channel ?? electronAlphaUpdaterChannel}. Use Settings → Updates to download and install.`
          : `No Electron update available on ${result.channel ?? electronAlphaUpdaterChannel}.`,
      );
    } catch (error) {
      setElectronAlphaUpdaterStatus(error instanceof Error ? error.message : safeStringify(error));
    } finally {
      setElectronAlphaUpdaterBusy(false);
    }
  }, [electronAlphaUpdaterChannel]);

  const [startupStatus, setStartupStatus] = useState<string | null>(null);

  const onStopHost = useCallback(async () => {
    clearStartupPreference();
    setStartupStatus(t("settings.startup_reset_hint"));
  }, []);

  const onResetStartupPreference = useCallback(async () => {
    clearStartupPreference();
    setStartupStatus(t("settings.startup_reset_hint"));
  }, []);

  const onSetEngineSource = useCallback((value: "path" | "sidecar" | "custom") => {
    setEngineSourceState(value);
    writeStoredString(ENGINE_SOURCE_KEY, value);
  }, []);

  const onPickEngineBinary = useCallback(async () => {
    if (!isDesktopRuntime()) {
      setServiceRestartError(t("settings.sandbox_requires_desktop"));
      return;
    }
    try {
      const target = await pickFile({ title: t("settings.custom_binary_label"), multiple: false });
      if (typeof target === "string" && target.trim()) {
        setEngineCustomBinPath(target);
        writeStoredString(ENGINE_CUSTOM_BIN_KEY, target);
      }
    } catch (error) {
      setServiceRestartError(error instanceof Error ? error.message : safeStringify(error));
    }
  }, []);

  const onClearEngineCustomBinPath = useCallback(() => {
    setEngineCustomBinPath("");
    clearStoredString(ENGINE_CUSTOM_BIN_KEY);
  }, []);

  const bootFullEngineStack = useCallback(async () => {
    const workspacePath = optionsRef.current.selectedWorkspaceRoot.trim();
    if (!workspacePath) {
      throw new Error(
        "Select a local workspace before starting the local server/engine.",
      );
    }

    const workspacePaths = [workspacePath];
    const workspacePathSet = new Set(workspacePaths);
    try {
      const list = (await workspaceBootstrapCmd()) as { workspaces?: Array<{ path?: string }> } | null;
      for (const entry of list?.workspaces ?? []) {
        const path = entry.path?.trim() ?? "";
        if (path && !workspacePathSet.has(path)) {
          workspacePaths.push(path);
          workspacePathSet.add(path);
        }
      }
    } catch {
    }

    const info = await engineStartCmd(workspacePath, {
      runtime: "direct",
      workspacePaths,
      engineEnableExa: readEngineEnableExa(),
    });

    try {
      const hostInfo = (await jidaiServerInfoCmd()) as {
        baseUrl?: string;
        ownerToken?: string;
        clientToken?: string;
        hostToken?: string;
        port?: number;
      } | null;
      if (hostInfo?.baseUrl) {
        writeJidaiServerSettings({
          urlOverride: hostInfo.baseUrl,
          token: hostInfo.ownerToken?.trim() || hostInfo.clientToken?.trim() || undefined,
          hostToken: hostInfo.hostToken?.trim() || undefined,
          portOverride: hostInfo.port ?? undefined,
        });
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("jidai-server-settings-changed"));
        }
      }
    } catch {
    }

    await jidaiServerStore.reconnectJidaiServer();
    await refreshEngineInfo();
    return info;
  }, [jidaiServerStore, refreshEngineInfo]);

  const onRestartEngine = useCallback(async () => {
    if (!isDesktopRuntime()) return;
    setEngineRestarting(true);
    setEngineServiceStatus(null);
    setServiceRestartError(null);
    try {
      await bootFullEngineStack();
      setEngineServiceStatus({
        tone: "success",
        message: t("settings.restart_succeeded_template", { service: "Jidai" }),
      });
      pushDeveloperLog("Restarted Jidai via engine_start");
    } catch (error) {
      const message = error instanceof Error ? error.message : safeStringify(error);
      setEngineServiceStatus({
        tone: "error",
        message: `${t("settings.restart_failed_template", { service: "Jidai" })} ${message}`,
      });
      setServiceRestartError(message);
    } finally {
      setEngineRestarting(false);
    }
  }, [bootFullEngineStack, pushDeveloperLog]);

  const onRestartJidaiServer = useCallback(async () => {
    if (!isDesktopRuntime()) return;
    setJidaiServerRestarting(true);
    setJidaiServiceStatus(null);
    setServiceRestartError(null);
    try {
      await jidaiServerRestartCmd();
      setJidaiServiceStatus({
        tone: "success",
        message: t("settings.restart_succeeded_template", { service: "Jidai server" }),
      });
      pushDeveloperLog("Restarted jidai-server");
      await jidaiServerStore.reconnectJidaiServer();
    } catch (error) {
      const message = error instanceof Error ? error.message : safeStringify(error);
      setJidaiServiceStatus({
        tone: "error",
        message: `${t("settings.restart_failed_template", { service: "Jidai server" })} ${message}`,
      });
      setServiceRestartError(message);
    } finally {
      setJidaiServerRestarting(false);
    }
  }, [jidaiServerStore, pushDeveloperLog]);

  const formatServiceLogs = useCallback(
    (stdout: string | null | undefined, stderr: string | null | undefined): string => {
      const out = (stdout ?? "").toString().trim();
      const err = (stderr ?? "").toString().trim();
      const sections: string[] = [];
      if (out) sections.push(`# stdout\n${out}`);
      if (err) sections.push(`# stderr\n${err}`);
      return sections.join("\n\n");
    },
    [],
  );

  const onCopyEngineLogs = useCallback(async () => {
    const text = formatServiceLogs(engineInfoState?.lastStdout, engineInfoState?.lastStderr);
    if (!text) {
      setEngineLogStatus(t("settings.no_logs_captured"));
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setEngineLogStatus(t("settings.copied_service_logs", { service: "Jidai" }));
    } catch (error) {
      setEngineLogStatus(error instanceof Error ? error.message : safeStringify(error));
    }
  }, [engineInfoState?.lastStderr, engineInfoState?.lastStdout, formatServiceLogs]);

  const onExportEngineLogs = useCallback(async () => {
    const text = formatServiceLogs(engineInfoState?.lastStdout, engineInfoState?.lastStderr);
    if (!text) {
      setEngineLogStatus(t("settings.no_logs_captured"));
      return;
    }
    try {
      downloadTextAsFile(
        `jidai-engine-${new Date().toISOString().replace(/[:.]/g, "-")}.log`,
        text,
        "text/plain",
      );
      setEngineLogStatus(t("settings.exported_developer_log"));
    } catch (error) {
      setEngineLogStatus(error instanceof Error ? error.message : safeStringify(error));
    }
  }, [engineInfoState?.lastStderr, engineInfoState?.lastStdout, formatServiceLogs]);

  const onCopyJidaiLogs = useCallback(async () => {
    const info = jidaiServerSnapshot.jidaiServerHostInfo;
    const text = formatServiceLogs(info?.lastStdout, info?.lastStderr);
    if (!text) {
      setJidaiLogStatus(t("settings.no_logs_captured"));
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setJidaiLogStatus(t("settings.copied_service_logs", { service: "Jidai server" }));
    } catch (error) {
      setJidaiLogStatus(error instanceof Error ? error.message : safeStringify(error));
    }
  }, [formatServiceLogs, jidaiServerSnapshot.jidaiServerHostInfo]);

  const onExportJidaiLogs = useCallback(async () => {
    const info = jidaiServerSnapshot.jidaiServerHostInfo;
    const text = formatServiceLogs(info?.lastStdout, info?.lastStderr);
    if (!text) {
      setJidaiLogStatus(t("settings.no_logs_captured"));
      return;
    }
    try {
      downloadTextAsFile(
        `jidai-server-${new Date().toISOString().replace(/[:.]/g, "-")}.log`,
        text,
        "text/plain",
      );
      setJidaiLogStatus(t("settings.exported_developer_log"));
    } catch (error) {
      setJidaiLogStatus(error instanceof Error ? error.message : safeStringify(error));
    }
  }, [formatServiceLogs, jidaiServerSnapshot.jidaiServerHostInfo]);

  const [resetStatus, setResetStatus] = useState<string | null>(null);

  const onOpenResetModal = useCallback(
    (mode: ResetModalMode) => {
      if (!isDesktopRuntime()) return;
      const message =
        mode === "all"
          ? "Reset ALL Jidai app data? Open sessions and workspaces will be removed."
          : "Reset onboarding state only?";
      if (typeof window !== "undefined" && !window.confirm(message)) {
        return;
      }
      setResetModalBusy(true);
      setResetStatus(null);
      void resetJidaiState(mode)
        .then(async () => {
          clearJidaiLocalStorageForReset(mode);
          setResetStatus(
            mode === "all"
              ? "Reset Jidai state. Restart the app to see changes."
              : "Reset onboarding state. Restart the app to see changes.",
          );
          pushDeveloperLog(`reset_jidai_state mode=${mode}`);
        })
        .catch((error) => {
          setRouteError(error instanceof Error ? error.message : safeStringify(error));
        })
        .finally(() => {
          setResetModalBusy(false);
        });
    },
    [pushDeveloperLog, setRouteError],
  );

  const onOpenNukeDialog = useCallback(async () => {
    if (!isDesktopRuntime()) return;
    setNukePreviewBusy(true);
    setNukeConfigStatus(null);
    try {
      const preview = await nukeJidaiAndEngineConfigPreview({ preserveBootstrap: true });
      setNukeManifestPreview(preview);
      setNukeConfirmationText("");
      setNukeDeleteBootstrap(false);
      setNukeDialogOpen(true);
    } catch (error) {
      setNukeConfigStatus(error instanceof Error ? error.message : safeStringify(error));
    } finally {
      setNukePreviewBusy(false);
    }
  }, []);

  const onSetNukeDeleteBootstrap = useCallback(async (deleteBootstrap: boolean) => {
    if (nukeConfigBusy || nukePreviewBusy) return;
    setNukeDeleteBootstrap(deleteBootstrap);
    setNukePreviewBusy(true);
    setNukeConfigStatus(null);
    try {
      const preview = await nukeJidaiAndEngineConfigPreview({ preserveBootstrap: !deleteBootstrap });
      setNukeManifestPreview(preview);
    } catch (error) {
      setNukeDeleteBootstrap(!deleteBootstrap);
      setNukeConfigStatus(error instanceof Error ? error.message : safeStringify(error));
    } finally {
      setNukePreviewBusy(false);
    }
  }, [nukeConfigBusy, nukePreviewBusy]);

  const onCloseNukeDialog = useCallback(() => {
    if (nukeConfigBusy) return;
    setNukeDialogOpen(false);
  }, [nukeConfigBusy]);

  const onConfirmNukeJidaiAndEngineConfig = useCallback(async () => {
    if (!isDesktopRuntime() || nukeConfirmationText.trim().toUpperCase() !== NUKE_CONFIRMATION_WORD) return;
    setNukeConfigBusy(true);
    setNukeConfigStatus(null);
    try {
      await revokeDenSessionBeforeNuke();
      await nukeJidaiAndEngineConfigAndExit({ preserveBootstrap: !nukeDeleteBootstrap });
    } catch (error) {
      setNukeConfigStatus(error instanceof Error ? error.message : safeStringify(error));
      setNukeConfigBusy(false);
      return;
    } finally {
      setNukeDialogOpen(false);
    }
  }, [nukeConfirmationText, nukeDeleteBootstrap]);

  const [workspaceDebugEventsStatus, setWorkspaceDebugEventsStatus] = useState<string | null>(null);
  const onClearWorkspaceDebugEvents = useCallback(async () => {
    setWorkspaceDebugEventsStatus("Workspace debug events are not retained in the React route yet.");
  }, []);

  const debugProps: DebugViewModelProps = useMemo(
    () => ({
      developerMode,
      busy: false,
      anyActiveRuns: false,
      startupPreference: "server",
      startupLabel:
        jidaiServerSnapshot.jidaiServerStatus === "connected"
          ? t("settings.jidai_server_label")
          : t("status.disconnected_label"),
      runtimeSummary,
      runtimeDebugReportJson,
      bootstrapConfigDebugJson,
      runtimeConfigStatus,
      runtimeConfigStatusError,
      runtimeDebugStatus,
      onCopyRuntimeDebugReport,
      onExportRuntimeDebugReport,
      developerLogRecordCount: developerLog.length,
      developerLogText: developerLog.join("\n"),
      developerLogStatus,
      onClearDeveloperLog,
      onCopyDeveloperLog,
      onExportDeveloperLog,
      electronMigrationAvailable: false,
      electronMigrationUrl,
      electronMigrationSha256,
      electronMigrationSha512,
      electronMigrationArtifactLabel,
      electronMigrationBusy,
      electronMigrationStatus,
      electronPreviewReleaseUrl: ELECTRON_ALPHA_RELEASE_PAGE_URL,
      onSetElectronMigrationUrl,
      onSetElectronMigrationSha256: setElectronMigrationSha256,
      onSetElectronMigrationSha512,
      onOpenElectronPreviewRelease,
      onResolveElectronAlphaArtifact,
      onRevealElectronMigrationBackup,
      onPrepareElectronMigrationSnapshot,
      onInstallElectronPreviewFromTauri,
      electronAlphaUpdaterAvailable: isElectronRuntime() && isMacPlatform(),
      electronAlphaUpdaterBusy,
      electronAlphaUpdaterStatus,
      electronAlphaUpdaterChannel,
      onSetElectronAlphaUpdaterChannel,
      onCheckElectronAlphaUpdates,
      onStopHost,
      onResetStartupPreference,
      engineSource,
      onSetEngineSource,
      engineCustomBinPath,
      engineCustomBinPathLabel: engineCustomBinPath.trim() || t("settings.no_custom_path_set"),
      onPickEngineBinary,
      onClearEngineCustomBinPath,
      onOpenResetModal,
      resetModalBusy,
      resetStatus,
      startupStatus,
      workspaceDebugEventsStatus,
      engineRestarting,
      jidaiServerRestarting,
      engineServiceStatus,
      jidaiServiceStatus,
      engineLogStatus,
      jidaiLogStatus,
      onCopyEngineLogs,
      onExportEngineLogs,
      onCopyJidaiLogs,
      onExportJidaiLogs,
      serviceRestartError,
      onRestartEngine,
      onRestartJidaiServer,
      engineCard,
      engineConnectCard,
      jidaiCard,
      jidaiServerDiagnostics: jidaiServerSnapshot.jidaiServerDiagnostics,
      runtimeWorkspaceId,
      jidaiServerCapabilities: jidaiServerSnapshot.jidaiServerCapabilities,
      pendingPermissions: {},
      events: [],
      workspaceDebugEvents: [],
      safeStringify,
      onClearWorkspaceDebugEvents,
      jidaiAuditEntries: jidaiServerSnapshot.jidaiAuditEntries,
      jidaiAuditStatus: auditStatusPill(jidaiServerSnapshot.jidaiAuditStatus),
      jidaiAuditError: jidaiServerSnapshot.jidaiAuditError,
      engineConnectStatus: null,
      engineDevModeEnabled: appBuild?.jidaiDevMode === true,
      nukeConfigBusy,
      nukeConfigStatus,
      nukePreviewBusy,
      nukeDialogOpen,
      nukeConfirmationText,
      nukeDeleteBootstrap,
      nukeManifestPreview,
      onOpenNukeDialog,
      onCloseNukeDialog,
      onSetNukeConfirmationText: setNukeConfirmationText,
      onSetNukeDeleteBootstrap,
      onConfirmNukeJidaiAndEngineConfig,
    }),
    [
      appBuild?.jidaiDevMode,
      developerLog,
      developerLogStatus,
      developerMode,
      bootstrapConfigDebugJson,
      electronMigrationBusy,
      electronMigrationArtifactLabel,
      electronMigrationSha256,
      electronMigrationSha512,
      electronMigrationStatus,
      electronMigrationUrl,
      electronAlphaUpdaterBusy,
      electronAlphaUpdaterChannel,
      electronAlphaUpdaterStatus,
      engineCard,
      engineCustomBinPath,
      engineSource,
      nukeConfigBusy,
      nukeConfigStatus,
      nukeConfirmationText,
      nukeDialogOpen,
      nukeManifestPreview,
      nukeDeleteBootstrap,
      nukePreviewBusy,
      onClearDeveloperLog,
      onClearEngineCustomBinPath,
      onClearWorkspaceDebugEvents,
      onCloseNukeDialog,
      onSetNukeDeleteBootstrap,
      onCopyDeveloperLog,
      onCopyRuntimeDebugReport,
      onExportDeveloperLog,
      onExportRuntimeDebugReport,
      onInstallElectronPreviewFromTauri,
      onCheckElectronAlphaUpdates,
      onConfirmNukeJidaiAndEngineConfig,
      onOpenElectronPreviewRelease,
      onOpenNukeDialog,
      onOpenResetModal,
      onPrepareElectronMigrationSnapshot,
      onPickEngineBinary,
      onResolveElectronAlphaArtifact,
      onRevealElectronMigrationBackup,
      onResetStartupPreference,
      onRestartEngine,
      onRestartJidaiServer,
      onSetElectronAlphaUpdaterChannel,
      onSetElectronMigrationSha512,
      onSetElectronMigrationUrl,
      onSetEngineSource,
      onStopHost,
      onCopyEngineLogs,
      onCopyJidaiLogs,
      onExportEngineLogs,
      onExportJidaiLogs,
      engineConnectCard,
      engineLogStatus,
      engineRestarting,
      engineServiceStatus,
      jidaiCard,
      jidaiLogStatus,
      jidaiServiceStatus,
      jidaiServerRestarting,
      resetStatus,
      startupStatus,
      workspaceDebugEventsStatus,
      jidaiServerSnapshot.jidaiAuditEntries,
      jidaiServerSnapshot.jidaiAuditError,
      jidaiServerSnapshot.jidaiAuditStatus,
      jidaiServerSnapshot.jidaiServerCapabilities,
      jidaiServerSnapshot.jidaiServerDiagnostics,
      jidaiServerSnapshot.jidaiServerStatus,
      resetModalBusy,
      runtimeConfigStatus,
      runtimeConfigStatusError,
      runtimeDebugReportJson,
      runtimeDebugStatus,
      runtimeSummary,
      runtimeWorkspaceId,
      serviceRestartError,
    ],
  );

  return debugProps;
}
