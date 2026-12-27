/** @jsxImportSource react */
import { useChatEngineClient } from "@/react-app/domains/models/use-chat-engine-client";
import { openNewSessionDraft } from "@/react-app/domains/session/chat/new-session-destination";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router";
import { toast } from "@/components/ui/sonner";

import {
  SUGGESTED_PLUGINS,
  filterJidaiExtensionCatalogForPlatform,
  resolveJidaiExtensionCatalogPlatform,
} from "@/app/constants";
import type { EnablementContext } from "@/app/enablement";
import { createClient, unwrap } from "@/app/lib/engine-client";
import {
  createJidaiServerClient,
  isLoopbackJidaiServerUrl,
  readJidaiServerSettings,
  type JidaiServerCapabilities,
  type JidaiServerClient,
  type JidaiWorkspaceInfo,
} from "@/app/lib/jidai-server";
import { buildJidaiEnvRuntimeKey } from "@/app/lib/jidai-env-runtime";
import { AGENT_CONTEXT_REQUEST } from "@/app/lib/agent-context-diagnostics";
import {
  getInitialThemeMode,
  setThemeMode as setAppThemeMode,
  type ThemeMode,
} from "@/app/theme";
import type {
  Client,
  ProviderListItem,
  SettingsTab,
  WorkspaceConnectionState,
  WorkspaceDisplay,
  WorkspaceSessionGroup,
} from "@/app/types";
import { t } from "@/i18n";
import { useModelPicker } from "@/react-app/domains/session/modals/use-model-picker";
import { DisabledProvidersContext } from "@/react-app/domains/models/disabled-providers";
import {
  type RouteWorkspace,
  type RouteSession,
  describeRouteError,
  getSessionStatus,
  isActiveSessionStatus,
  listRouteSessions,
  mapDesktopWorkspace,
  mergeRouteWorkspaces,
  orderRouteWorkspaces,
  readRouteSessionsWithRetry,
  toSessionGroups,
  workspaceLabel,
} from "@/react-app/shell/route-workspaces";
import {
  commitRouteWorkspaceSelection,
  createRouteRefreshLifecycle,
  mapRouteWorkspaceLoads,
  publishSettingsShellAndLoadHistory,
  routeWorkspaceSelectionCommitter,
} from "@/react-app/shell/route-refresh-control";
import { createConnectionsStore, useConnectionsStoreSnapshot } from "@/react-app/domains/connections/store";
import { createJidaiServerStore, useJidaiServerStoreSnapshot } from "@/react-app/domains/connections/jidai-server-store";
import { createProviderAuthStore, useProviderAuthStoreSnapshot } from "@/react-app/domains/connections/provider-auth/store";
import ProviderAuthModal, { PROVIDER_LABELS } from "@/react-app/domains/connections/provider-auth/provider-auth-modal";
import ConnectionsModals from "@/react-app/domains/connections/modals";
import { AiSettingsView } from "@/react-app/domains/settings/pages/ai-view";
import { useProviderAccounts } from "@/react-app/infra/provider-accounts";
import { deviceProviders, useLocalProviderEngineStates } from "@/react-app/domains/connections/provider-auth/local-provider-engine-state";
import { OllamaConfig } from "@/react-app/domains/settings/ollama-config";
import "@/react-app/domains/settings/browser-extension-config";
import { useSettingsExtensionController } from "@/react-app/domains/settings/settings-extension-controller";
import { buildExtensionItems } from "@/react-app/domains/settings/extension-items";
import { isJidaiExtensionEnabled, JIDAI_EXTENSION_STATE_CHANGED } from "@/react-app/domains/settings/extension-state";
import { PreferencesView } from "@/react-app/domains/settings/pages/preferences-view";
import { YouView } from "@/brand/settings/you-view";
import { MacApps } from "@/brand/settings/mac-apps";
import { LaterView } from "@/brand/settings/later-view";
import { AuthorizedFoldersPanel } from "@/react-app/domains/settings/panels/authorized-folders-panel";
import { AlwaysAllowedPanel } from "@/react-app/domains/settings/panels/always-allowed-panel";
import { SandboxPanel } from "@/react-app/domains/settings/panels/sandbox-panel";
import { SettingsStack } from "@/react-app/domains/settings/settings-section";
import { SETTINGS_DISCOVERY_TIMEOUT_MS, settingsWorkspaceState, type WorkspaceRegistryState } from "@/react-app/domains/settings/state/workspace-discovery";
import { AdvancedView } from "@/react-app/domains/settings/pages/advanced-view";
import { ClaudeImportView } from "@/react-app/domains/settings/pages/claude-import-view";
import { AppearanceView } from "@/react-app/domains/settings/pages/appearance-view";
import { KeyboardShortcutsView } from "@/react-app/domains/settings/pages/keyboard-shortcuts-view";
import { ComputerUseView } from "@/react-app/domains/settings/pages/computer-use-view";
import { PrivateValues, RememberedFileSends, RememberedFileSharing } from "@/react-app/domains/settings/pages/computer-use-view";
import { isEngineV2Client } from "@/app/lib/engine-v2-adapter";
import { createOpaqueDiagnosticsScopeKey } from "@/react-app/domains/settings/pages/agent-context-diagnostics-section";
import { DebugView } from "@/react-app/domains/settings/pages/debug-view";
import { EnvironmentView } from "@/react-app/domains/settings/pages/environment-view";
import { ExtensionsView, sectionForFilter, type ExtensionsSection } from "@/react-app/domains/settings/pages/extensions-view";
import { McpView } from "@/react-app/domains/settings/pages/mcp-view";
import { UpdatesView } from "@/react-app/domains/settings/pages/updates-view";
import { useDebugViewModel } from "@/react-app/domains/settings/state/debug-view-model";
import { useDesktopUpdater } from "@/react-app/domains/settings/state/desktop-updater-provider";
import { useBootState } from "./boot-state";
import { SettingsShell } from "@/react-app/domains/settings/shell/settings-shell";
import { createExtensionsStore, useExtensionsStoreSnapshot } from "@/react-app/domains/settings/state/extensions-store";
import { usePlatform } from "@/react-app/kernel/platform";
import { useLocal } from "@/react-app/kernel/local-provider";
import {
  jidaiServerInfo,
  jidaiServerRestart,
  engineStart,
  resolveWorkspaceListSelectedId,
  workspaceBootstrap,
  workspaceForget,
  workspaceSetRuntimeActive,
  workspaceSetSelected,
  readDesktopDistributionInfo,
  type WorkspaceInfo,
  type WorkspaceList,
  revealDesktopItemInDir,
} from "@/app/lib/desktop";
import {
  isDesktopRuntime,
  isElectronRuntime,
  isMacPlatform,
  normalizeDirectoryPath,
  resolveModelDisplayName,
  resolveProviderDisplayName,
  safeStringify,
} from "@/app/utils";
import { RenameWorkspaceModal } from "@/react-app/domains/workspace/rename-workspace-modal";
import { ModelPickerModal } from "@/react-app/domains/session/modals/model-picker-modal";
import type { ModelRef } from "@/app/types";
import { workspaceSwatchColor } from "@/react-app/domains/session/sidebar/utils";
import { recordInspectorEvent } from "../../app/lib/app-inspector";
import {
  ensureDesktopLocalJidaiConnection,
  shouldAttemptDesktopLocalReconnect,
} from "./desktop-local-jidai";
import { reloadEngineWithDesktopFallback } from "./engine-reload-escalation";
import { resolveJidaiConnection } from "./jidai-connection";
import { abortSessionSafe, listCommands } from "@/app/lib/engine-session";
import { notifyAlert } from "./notifications";
import { useReloadCoordinator } from "./reload-coordinator";
import { CommandPalette, type PaletteItem } from "./command-palette";
import { buildCommandPaletteSessions } from "./command-palette-sessions";
import { useCommandPaletteShortcut } from "./use-shell-shortcuts";
import { SETTINGS_FIND_LABEL } from "@/react-app/domains/settings/find/settings-find";
import { useSettingsFindStore } from "@/react-app/domains/settings/find/settings-find-store";
import { applyDefaultModelPreference } from "./command-palette-models";
import { readActiveWorkspaceId, writeActiveWorkspaceId } from "./session-memory";
import { useUiStateStore } from "./ui-state-store";
import {
  automationsRoute,
  globalExtensionsRoute,
  settingsReturnRoute,
  workspaceExtensionsRoute,
  workspaceSessionRoute,
  workspaceSettingsRoute,
} from "./workspace-routes";
import { getReactQueryClient } from "@/react-app/infra/query-client";
import { refreshProviderListQueries } from "@/react-app/infra/provider-list-query";
import {
  createWorkspaceServerClientResolver,
  useWorkspaceServerClient,
} from "@/react-app/infra/workspace-server-client";
import { resolveEngineRootEndpoint } from "@/app/lib/workspace-endpoint";
import {
  buildLocalProviderInstallPatch,
  buildLocalProviderSyncPatch,
  type LocalProviderInstallInput,
  type LocalProviderSyncInput,
} from "@/react-app/domains/settings/openai-image-extension";
import {
  libraryAgentsFromEngine,
  libraryCommandsFromSlashOptions,
  type LibraryAgentItem,
  type LibraryCommandItem,
} from "@/react-app/domains/settings/library";

const ROUTE_JIDAI_CAPABILITIES: JidaiServerCapabilities = {
  skills: { read: true, write: true, source: "jidai" },
  plugins: { read: true, write: true },
  mcp: { read: true, write: true },
  commands: { read: true, write: true },
  config: { read: true, write: true },
};

async function reloadEngineOrRestartDesktop(
  client: Pick<JidaiServerClient, "reloadEngine">,
  workspaceId: string,
  afterRestart?: () => Promise<void>,
): Promise<void> {
  const { restartedEngine } = await reloadEngineWithDesktopFallback(client, workspaceId);
  if (restartedEngine) {
    await afterRestart?.();
  }
}

function reconcileSelectedWorkspaceId(
  currentId: string,
  serverList: { activeId?: string | null },
  desktopList: WorkspaceList | null,
  workspaces: RouteWorkspace[],
) {
  const current = currentId.trim();
  const serverIds = new Set(workspaces.map((workspace) => workspace.id));
  if (current && serverIds.has(current)) return current;

  const desktopSelectedId = resolveWorkspaceListSelectedId(desktopList);
  const desktopSelected = desktopSelectedId
    ? desktopList?.workspaces?.find((workspace) => workspace.id === desktopSelectedId)
    : null;
  const currentDesktop = current
    ? desktopList?.workspaces?.find((workspace) => workspace.id === current)
    : null;
  const selectedPath = normalizeDirectoryPath((currentDesktop ?? desktopSelected)?.path ?? "");

  if (selectedPath) {
    const pathMatch = workspaces.find(
      (workspace) => normalizeDirectoryPath(workspace.path ?? "") === selectedPath,
    );
    if (pathMatch) return pathMatch.id;
  }

  return serverList.activeId?.trim() || desktopSelectedId || workspaces[0]?.id || "";
}

const SETTINGS_HIDE_TITLEBAR_KEY = "jidai.react.settings.hide-titlebar";

export function parseSettingsPath(pathname: string): {
  tab: SettingsTab;
  redirectPath: string | null;
  advancedSection?: string;
  extensionsSection?: ExtensionsSection;
  extensionDetailId?: string;
} {
  const trimmed = pathname
    .replace(/^\/workspace\/[^/]+\/settings\/?/, "")
    .replace(/^\/settings\/?/, "")
    .replace(/^\/+|\/+$/g, "");
  if (!trimmed) {
    return { tab: "general", redirectPath: "general" };
  }

  const [head, tail] = trimmed.split("/");
  switch (head) {
    case "general":
    case "ai":
    case "ollama":
    case "preferences":
    case "permissions":
    case "appearance":
    case "shortcuts":
    case "later":
    case "computer":
    case "environment":
    case "debug":
    case "import":
      return { tab: head, redirectPath: null };
    case "advanced":
      return { tab: "advanced", redirectPath: null, advancedSection: tail };
    // The app doesn't fetch updates, so there is no page for them.
    case "updates":
      return { tab: "general", redirectPath: "general" };
    case "connect":
      return { tab: "extensions", redirectPath: "extensions", extensionsSection: "all" };
    case "recovery":
      return { tab: "advanced", redirectPath: "advanced" };
    case "skills":
      return { tab: "extensions", redirectPath: "extensions/skills", extensionsSection: "skills" };
    case "mcp":
      return { tab: "extensions", redirectPath: "extensions/mcps", extensionsSection: "mcps" };
    case "extensions":
      if (tail === "mcp") return { tab: "extensions", redirectPath: "extensions/mcps", extensionsSection: "mcps" };
      if (
        tail === "apps"
        || tail === "connections"
        || tail === "mcps"
        || tail === "skills"
        || tail === "commands"
        || tail === "agents"
        || tail === "plugins"
        || tail === "models"
        || tail === "needs-sign-in"
        || tail === "needs-admin-setup"
        || tail === "ready"
      ) {
        return { tab: "extensions", redirectPath: null, extensionsSection: tail };
      }
      if (tail) {
        return {
          tab: "extensions",
          redirectPath: null,
          extensionsSection: "all",
          extensionDetailId: decodeURIComponent(tail),
        };
      }
      return { tab: "extensions", redirectPath: null, extensionsSection: "all" };
    default:
      return { tab: "general", redirectPath: "general" };
  }
}

export function parseExtensionsPath(pathname: string): ReturnType<typeof parseSettingsPath> {
  const extensionPath = pathname
    .replace(/^\/workspace\/[^/]+\/extensions\/?/, "")
    .replace(/^\/extensions\/?/, "")
    .replace(/^\/+|\/+$/g, "");
  return parseSettingsPath(`/settings/extensions${extensionPath ? `/${extensionPath}` : ""}`);
}

function readStoredBoolean(key: string, fallback: boolean) {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw == null) return fallback;
    return raw === "1";
  } catch {
    return fallback;
  }
}

function writeStoredBoolean(key: string, value: boolean) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value ? "1" : "0");
  } catch {
  }
}

function readNavigationWorkspaceId(state: unknown): string | null {
  if (!state || typeof state !== "object") return null;
  const value = (state as { workspaceId?: unknown }).workspaceId;
  return typeof value === "string" ? value.trim() || null : null;
}

function readNavigationSessionId(state: unknown): string | null {
  if (!state || typeof state !== "object") return null;
  const value = (state as { sessionId?: unknown }).sessionId;
  return typeof value === "string" ? value.trim() || null : null;
}

function findSessionWorkspaceId(
  sessionId: string | null,
  entries: Array<{ workspaceId: string; sessions: any[] }>,
) {
  const id = sessionId?.trim();
  if (!id) return null;
  return entries.find((entry) => entry.sessions.some((session) => session?.id === id))?.workspaceId ?? null;
}

export function settingsPathForRoute(route: ReturnType<typeof parseSettingsPath>) {
  if (route.tab === "advanced" && route.advancedSection) return `advanced/${route.advancedSection}`;
  if (route.tab === "extensions" && route.extensionDetailId) {
    return `extensions/${encodeURIComponent(route.extensionDetailId)}`;
  }
  if (route.tab === "extensions" && route.extensionsSection && route.extensionsSection !== "all") {
    return `extensions/${route.extensionsSection}`;
  }
  return route.tab;
}

export function extensionsPathForRoute(route: ReturnType<typeof parseSettingsPath>) {
  if (route.extensionDetailId) {
    return encodeURIComponent(route.extensionDetailId);
  }
  if (route.extensionsSection && route.extensionsSection !== "all") {
    return route.extensionsSection;
  }
  return "";
}

export type SettingsSurfaceProps = {
  embedded?: boolean;
  standaloneExtensions?: boolean;
  libraryHeaderActionsTarget?: HTMLDivElement | null;
  initialPath?: string;
  workspaceId?: string;
  onClose?: () => void;
};

function PermissionsRouteStart() {
  const marked = useRef(false);
  const markStart = useCallback((element: HTMLSpanElement | null) => {
    if (!element || marked.current) return;
    marked.current = true;
    performance.mark("jidai:permissions:route-start");
  }, []);
  return <span hidden ref={markStart} />;
}

export function settingsDeveloperModePaletteItem(
  developerMode: boolean,
  action: () => void,
): PaletteItem {
  return {
    id: "developer-mode.toggle",
    title: developerMode ? t("settings.disable_developer_mode") : t("settings.enable_developer_mode"),
    detail: t("settings.developer_mode_desc"),
    meta: developerMode ? "On" : "Off",
    searchText: "developer dev mode debug diagnostics toggle enable disable",
    action,
  };
}

function SettingsRouteContent(props: SettingsSurfaceProps = {}) {
  const navigate = useNavigate();
  const toggleSidebar = useUiStateStore((state) => state.toggleSidebar);
  const location = useLocation();
  const params = useParams<{ workspaceId?: string }>();
  const routeWorkspaceId = props.workspaceId?.trim() || params.workspaceId?.trim() || "";
  const routeWorkspaceIdRef = useRef(routeWorkspaceId);
  routeWorkspaceIdRef.current = routeWorkspaceId;
  const local = useLocal();
  const platform = usePlatform();
  const reloadCoordinator = useReloadCoordinator();
  const [embeddedPath, setEmbeddedPath] = useState(props.initialPath ?? "general");
  const route = props.embedded
    ? parseSettingsPath(`/settings/${embeddedPath}`)
    : props.standaloneExtensions
      ? parseExtensionsPath(location.pathname)
      : parseSettingsPath(location.pathname);
  const navigationWorkspaceId = readNavigationWorkspaceId(location.state);
  const navigationSessionId = readNavigationSessionId(location.state);

  const permissionsTabRef = useRef(route.tab === "permissions");
  permissionsTabRef.current = route.tab === "permissions";
  const [loading, setLoading] = useState(true);
  const [workspaceRegistry, setWorkspaceRegistry] = useState<WorkspaceRegistryState>("pending");
  const [discoveryDeadlineReached, setDiscoveryDeadlineReached] = useState(false);
  const [discoveryRetry, setDiscoveryRetry] = useState(0);
  const [workspaces, setWorkspaces] = useState<RouteWorkspace[]>([]);
  const [sessionsByWorkspaceId, setSessionsByWorkspaceId] = useState<Record<string, RouteSession[]>>({});
  const [errorsByWorkspaceId, setErrorsByWorkspaceId] = useState<Record<string, string | null>>({});
  const [workspaceConnectionOverrides, setWorkspaceConnectionOverrides] = useState<Record<string, WorkspaceConnectionState>>({});
  const [legacySelectedWorkspaceId, setLegacySelectedWorkspaceId] = useState(() => navigationWorkspaceId ?? readActiveWorkspaceId() ?? "");
  const selectedWorkspaceId = routeWorkspaceId || legacySelectedWorkspaceId;

  useEffect(() => {
    if (!props.embedded) return;
    if (route.redirectPath) {
      setEmbeddedPath(route.redirectPath);
      return;
    }
  }, [props.embedded, route.redirectPath]);

  const navigateSettingsPath = useCallback((path: string) => {
    if (props.embedded) {
      setEmbeddedPath(path);
      return;
    }
    if (props.standaloneExtensions) {
      const extensionPath = path.replace(/^extensions\/?/, "");
      navigate(
        selectedWorkspaceId
          ? workspaceExtensionsRoute(selectedWorkspaceId, extensionPath)
          : globalExtensionsRoute(extensionPath),
        { state: location.state },
      );
      return;
    }
    navigate(
      selectedWorkspaceId ? workspaceSettingsRoute(selectedWorkspaceId, path) : `/settings/${path}`,
      { state: location.state },
    );
  }, [location.state, navigate, props.embedded, props.standaloneExtensions, selectedWorkspaceId]);
  const [baseUrl, setBaseUrl] = useState("");
  const [token, setToken] = useState("");
  const [jidaiClient, setJidaiClient] = useState<JidaiServerClient | null>(null);
  const [activeClient, setActiveClient] = useState<Client | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const workspacesRef = useRef<RouteWorkspace[]>([]);
  const lastRequestedRouteWorkspaceIdRef = useRef("");
  const refreshLifecycleRef = useRef(createRouteRefreshLifecycle());
  const serverActiveWorkspaceIdRef = useRef("");
  const reconnectAttemptedWorkspaceIdRef = useRef("");
  const refreshMcpServersRef = useRef<(() => void | Promise<void>) | null>(null);
  const notifyMcpReloadingRef = useRef<(() => void) | null>(null);
  const pollMcpServersAfterReloadRef = useRef<(() => void | Promise<void>) | null>(null);
  const [providers, setProviders] = useState<ProviderListItem[]>([]);
  const [providerDefaults, setProviderDefaults] = useState<Record<string, string>>({});
  const [providerConnectedIds, setProviderConnectedIds] = useState<string[]>([]);
  const [disabledProviders, setDisabledProviders] = useState<string[]>([]);
  const [developerMode, setDeveloperMode] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem("jidai.developerMode") === "1";
  });
  const toggleDeveloperMode = useCallback(() => {
    setDeveloperMode((current) => {
      const next = !current;
      try { window.localStorage.setItem("jidai.developerMode", next ? "1" : "0"); } catch {}
      return next;
    });
  }, []);
  const [themeMode, setThemeModeState] = useState<ThemeMode>(getInitialThemeMode);
  const [hideTitlebar, setHideTitlebar] = useState(() => readStoredBoolean(SETTINGS_HIDE_TITLEBAR_KEY, false));
  const [configActionStatus, setConfigActionStatus] = useState<string | null>(null);
  const [enablingProviderId, setEnablingProviderId] = useState<string | null>(null);
  const [revealConfigBusy, setRevealConfigBusy] = useState(false);
  const [resetConfigBusy, setResetConfigBusy] = useState(false);
  const [renameWorkspaceId, setRenameWorkspaceId] = useState<string | null>(null);
  const [renameWorkspaceTitle, setRenameWorkspaceTitle] = useState("");
  const [renameWorkspaceBusy, setRenameWorkspaceBusy] = useState(false);
  const [autoCompactContext, setAutoCompactContext] = useState(true);
  const [autoCompactContextBusy, setAutoCompactContextBusy] = useState(false);
  const [autoCompactContextLoaded, setAutoCompactContextLoaded] = useState(false);
  const [localProviderBusy, setLocalProviderBusy] = useState(false);
  const [localProviderStatus, setLocalProviderStatus] = useState<string | null>(null);
  const [localProviderError, setLocalProviderError] = useState<string | null>(null);
  const [extensionStateVersion, setExtensionStateVersion] = useState(0);
  const [userEnvKeys, setUserEnvKeys] = useState<string[]>([]);
  const emptyWorkspaceDisplay = useMemo<WorkspaceDisplay>(
    () => ({
      id: "",
      name: t("session.workspace_fallback"),
      path: "",
      preset: "starter",
      workspaceType: "local",
    }),
    [],
  );

  const routeStateRef = useRef({
    activeClient: null as Client | null,
    providerClient: activeClient,
    providerBaseUrl: "",
    selectedWorkspaceId: "",
    selectedWorkspaceRoot: "",
    selectedWorkspaceType: "local" as const,
    runtimeWorkspaceId: null as string | null,
    jidaiServerClient: null as JidaiServerClient | null,
    selectedWorkspaceJidaiClient: null as JidaiServerClient | null,
    jidaiServerStatus: "disconnected" as "connected" | "disconnected",
    jidaiServerCapabilities: null as JidaiServerCapabilities | null,
    selectedWorkspaceDisplay: emptyWorkspaceDisplay as WorkspaceDisplay,
    providerItems: [] as ProviderListItem[],
    providerDefaults: {} as Record<string, string>,
    providerConnectedIds: [] as string[],
    disabledProviders: [] as string[],
    developerMode: false,
  });

  const selectedWorkspace = useMemo(
    () => workspaces.find((workspace) => workspace.id === selectedWorkspaceId) ?? (selectedWorkspaceId ? null : workspaces[0] ?? null),
    [selectedWorkspaceId, workspaces],
  );
  const workspaceConnectionStateById: Record<string, WorkspaceConnectionState> = workspaceConnectionOverrides;
  const selectedWorkspaceRoot = selectedWorkspace?.path?.trim() || "";
  const selectedWorkspaceDisplay = useMemo<WorkspaceDisplay>(
    () =>
      selectedWorkspace
        ? {
            id: selectedWorkspace.id,
            name: selectedWorkspace.name ?? selectedWorkspace.displayNameResolved,
            path: selectedWorkspace.path ?? "",
            preset: "starter",
            workspaceType: selectedWorkspace.workspaceType ?? "local",
            displayName: selectedWorkspace.displayNameResolved,
          }
        : emptyWorkspaceDisplay,
    [emptyWorkspaceDisplay, selectedWorkspace],
  );
  const workspaceServerClientResolver = useMemo(
    () => createWorkspaceServerClientResolver({ baseUrl, token }),
    [baseUrl, token],
  );
  const workspaceSelectionCommitRef = useRef<(workspaceId: string) => Promise<void>>(async () => undefined);
  workspaceSelectionCommitRef.current = async (workspaceId) => {
    await commitRouteWorkspaceSelection({
      workspaceId,
      desktopRuntime: isDesktopRuntime(),
      setDesktopSelected: workspaceSetSelected,
      setDesktopRuntimeActive: workspaceSetRuntimeActive,
      activateWorkspace: async (selectedId) => {
        const workspace = workspacesRef.current.find((item) => item.id === selectedId) ?? null;
        const endpoint = workspaceServerClientResolver(workspace);
        if (!endpoint) throw new Error(`Workspace endpoint unavailable for ${selectedId}.`);
        if (workspace?.workspaceType === "local" && serverActiveWorkspaceIdRef.current === selectedId) return;
        const registry = jidaiClient?.baseUrl === endpoint.baseUrl ? jidaiClient : endpoint.client;
        await registry?.activateWorkspace(endpoint.workspaceId, { persist: true });
        if (workspace?.workspaceType === "local") serverActiveWorkspaceIdRef.current = selectedId;
      },
    });
  };
  const selectedWorkspaceEndpoint = useWorkspaceServerClient(selectedWorkspace, { baseUrl, token });
  const engineRootEndpoint = useMemo(
    () => (isDesktopRuntime() && !loading && workspaces.length === 0
      ? resolveEngineRootEndpoint({ baseUrl, token })
      : null),
    [baseUrl, loading, token, workspaces.length],
  );
  const engineUrl = selectedWorkspaceEndpoint?.engineUrl ?? engineRootEndpoint?.engineUrl ?? "";

  const engineApi = useMemo(() => {
    if (!selectedWorkspaceEndpoint) {
      return engineRootEndpoint
        ? createClient(engineRootEndpoint.engineUrl, undefined, { token: engineRootEndpoint.token, mode: "jidai" })
        : null;
    }
    if (!selectedWorkspaceEndpoint.token) return null;
    return createClient(
      selectedWorkspaceEndpoint.engineUrl,
      selectedWorkspaceRoot || undefined,
      {
        token: selectedWorkspaceEndpoint.token,
        mode: "jidai",
      },
    );
  }, [engineRootEndpoint, selectedWorkspaceEndpoint, selectedWorkspaceRoot]);

  const chatEngine = useChatEngineClient({
    endpoint: selectedWorkspaceEndpoint,
    engineRoot: engineRootEndpoint,
    serverClient: jidaiClient,
    workspaceRoot: selectedWorkspaceRoot,
    fallback: { client: engineApi, baseUrl: engineUrl },
  });

  routeStateRef.current = {
    activeClient,
    providerClient: chatEngine.client,
    providerBaseUrl: chatEngine.baseUrl,
    selectedWorkspaceId,
    selectedWorkspaceRoot,
    selectedWorkspaceType: selectedWorkspace?.workspaceType ?? "local",
    runtimeWorkspaceId: selectedWorkspace?.id ?? null,
    jidaiServerClient: jidaiClient,
    selectedWorkspaceJidaiClient: jidaiClient,
    jidaiServerStatus: jidaiClient ? "connected" : "disconnected",
    jidaiServerCapabilities: jidaiClient ? ROUTE_JIDAI_CAPABILITIES : null,
    selectedWorkspaceDisplay,
    providerItems: providers,
    providerDefaults,
    providerConnectedIds,
    disabledProviders,
    developerMode,
  };

  const activeReloadBlockingSessions = useMemo(
    () =>
      Object.values(sessionsByWorkspaceId)
        .flat()
        .flatMap((session) => {
          if (!isActiveSessionStatus(getSessionStatus(session))) return [];
          const id = String(session?.id ?? "");
          if (!id) return [];
          return [{
            id,
            title:
              String(session?.title ?? session?.slug ?? session?.id ?? "").trim() ||
              t("session.untitled"),
          }];
        }),
    [sessionsByWorkspaceId],
  );

  const jidaiServerStore = useMemo(
    () =>
      createJidaiServerStore({
        startupPreference: () => {
          if (!isDesktopRuntime()) return "server";
          const stored = readJidaiServerSettings();
          const storedUrl = stored.urlOverride?.trim() ?? "";
          return storedUrl && !isLoopbackJidaiServerUrl(storedUrl) ? "server" : "local";
        },
        documentVisible: () => typeof document === "undefined" || document.visibilityState === "visible",
        developerMode: () => routeStateRef.current.developerMode,
        runtimeWorkspaceId: () => routeStateRef.current.runtimeWorkspaceId,
      }),
    [],
  );
  const connectionsStore = useMemo(
    () =>
      createConnectionsStore({
        client: () => routeStateRef.current.activeClient,
        chatClient: () => routeStateRef.current.providerClient,
        setClient: setActiveClient,
        projectDir: () => routeStateRef.current.selectedWorkspaceRoot,
        selectedWorkspaceId: () => routeStateRef.current.selectedWorkspaceId,
        selectedWorkspaceRoot: () => routeStateRef.current.selectedWorkspaceRoot,
        workspaceType: () => routeStateRef.current.selectedWorkspaceType,
        jidaiServer: jidaiServerStore,
        runtimeWorkspaceId: () => routeStateRef.current.runtimeWorkspaceId,
        ensureRuntimeWorkspaceId: async () =>
          routeStateRef.current.runtimeWorkspaceId?.trim() ||
          routeStateRef.current.selectedWorkspaceId.trim() ||
          null,
        developerMode: () => routeStateRef.current.developerMode,
        markReloadRequired: reloadCoordinator.markReloadRequired,
      }),
    [jidaiServerStore, reloadCoordinator.markReloadRequired],
  );
  refreshMcpServersRef.current = connectionsStore.refreshMcpServers;
  notifyMcpReloadingRef.current = connectionsStore.notifyMcpReloading;
  pollMcpServersAfterReloadRef.current = connectionsStore.pollMcpServersAfterReload;
  const readMcpConfigFile = useCallback(
    (scope: "project" | "global") => connectionsStore.readMcpConfigFile(scope),
    [connectionsStore],
  );
  const providerAuthStore = useMemo(
    () =>
      createProviderAuthStore({
        nativeJidaiClient: () => routeStateRef.current.selectedWorkspaceJidaiClient,
        nativeWorkspaceId: () => routeStateRef.current.runtimeWorkspaceId,
        client: () => routeStateRef.current.providerClient,
        providers: () => routeStateRef.current.providerItems,
        providerDefaults: () => routeStateRef.current.providerDefaults,
        providerConnectedIds: () => routeStateRef.current.providerConnectedIds,
        disabledProviders: () => routeStateRef.current.disabledProviders,
        providerBaseUrl: () => routeStateRef.current.providerBaseUrl,
        selectedWorkspaceDisplay: () => routeStateRef.current.selectedWorkspaceDisplay,
        selectedWorkspaceRoot: () => routeStateRef.current.selectedWorkspaceRoot,
        runtimeWorkspaceId: () => routeStateRef.current.runtimeWorkspaceId,
        ensureRuntimeWorkspaceId: async () =>
          routeStateRef.current.runtimeWorkspaceId?.trim() ||
          routeStateRef.current.selectedWorkspaceId.trim() ||
          null,
        jidaiServer: jidaiServerStore,
        setProviders,
        setProviderDefaults,
        setProviderConnectedIds,
        setDisabledProviders,
        markEngineConfigReloadRequired: () => {
          setConfigActionStatus(t("settings.config_updated"));
          reloadCoordinator.markReloadRequired("config", {
            type: "config",
            name: "jidai-code.json",
            action: "updated",
          });
        },
      }),
    [jidaiServerStore, reloadCoordinator.markReloadRequired],
  );
  const extensionsStore = useMemo(
    () =>
      createExtensionsStore({
        client: () => routeStateRef.current.activeClient,
        projectDir: () => routeStateRef.current.selectedWorkspaceRoot,
        selectedWorkspaceId: () => routeStateRef.current.selectedWorkspaceId,
        selectedWorkspaceRoot: () => routeStateRef.current.selectedWorkspaceRoot,
        workspaceType: () => routeStateRef.current.selectedWorkspaceType,
        jidaiServer: jidaiServerStore,
        jidaiServerConnection: () => ({
          jidaiServerClient: routeStateRef.current.jidaiServerClient,
          jidaiServerStatus: routeStateRef.current.jidaiServerStatus,
          jidaiServerCapabilities: routeStateRef.current.jidaiServerCapabilities,
        }),
        runtimeWorkspaceId: () => routeStateRef.current.runtimeWorkspaceId,
        ensureRuntimeWorkspaceId: async () =>
          routeStateRef.current.runtimeWorkspaceId?.trim() ||
          routeStateRef.current.selectedWorkspaceId.trim() ||
          null,
        setBusy,
        setBusyLabel,
        setBusyStartedAt: () => {},
        setError: (message) => {
          if (message) {
            toast.error(message);
          }
        },
        markReloadRequired: reloadCoordinator.markReloadRequired,
      }),
    [jidaiServerStore, reloadCoordinator.markReloadRequired],
  );
  const jidaiServerSnapshot = useJidaiServerStoreSnapshot(jidaiServerStore);
  const connectionsSnapshot = useConnectionsStoreSnapshot(connectionsStore);
  const providerAuthSnapshot = useProviderAuthStoreSnapshot(providerAuthStore);
  const extensionsSnapshot = useExtensionsStoreSnapshot(extensionsStore);

  const jidaiServerStatusForMcp = jidaiServerSnapshot.jidaiServerStatus;
  useEffect(() => {
    if (jidaiServerStatusForMcp !== "connected") return;
    void connectionsStore.refreshMcpServers();
  }, [connectionsStore, jidaiServerStatusForMcp]);

  const [replacement, setReplacement] = useState<{
    provider: string;
    id: string;
    label: string;
    workspace: string | null;
    baseUrl: string;
  } | null>(null);
  const handleOpenProviderAuth = useCallback((preferredProviderId?: string) => {
    setReplacement(null);
    void providerAuthStore.openProviderAuthModal(preferredProviderId ? { preferredProviderId } : undefined);
  }, [providerAuthStore]);

  const debugViewProps = useDebugViewModel({
    developerMode,
    jidaiServerStore,
    jidaiServerSnapshot,
    runtimeWorkspaceId: selectedWorkspace?.id ?? null,
    selectedWorkspaceRoot,
    setRouteError: (message) => {
      if (message) {
        toast.error(message);
      }
    },
  });
  const electronUpdaterState = useDesktopUpdater();
  const { updateAutoCheck, setUpdateAutoCheck, updateAutoDownload, setUpdateAutoDownload } = electronUpdaterState;

  const workspaceSessionGroups = useMemo(
    () => toSessionGroups(workspaces, sessionsByWorkspaceId, errorsByWorkspaceId,
      new Set(workspaces.filter((workspace) => !(workspace.id in sessionsByWorkspaceId)).map((workspace) => workspace.id))),
    [errorsByWorkspaceId, sessionsByWorkspaceId, workspaces],
  );

  const runtimeWorkspaceId = selectedWorkspaceEndpoint?.workspaceId ?? selectedWorkspace?.id ?? null;
  routeStateRef.current.runtimeWorkspaceId = runtimeWorkspaceId;
  routeStateRef.current.selectedWorkspaceJidaiClient = selectedWorkspaceEndpoint?.client ?? jidaiClient;
  useEffect(() => {
    setActiveClient(engineApi);
  }, [engineApi]);

  const [libraryCommands, setLibraryCommands] = useState<LibraryCommandItem[]>([]);
  const [libraryAgents, setLibraryAgents] = useState<LibraryAgentItem[]>([]);
  const agentClient = chatEngine.client ?? engineApi;
  const loadLibraryLists = useCallback(async () => {
    if (engineApi && agentClient) {
      try {
        const [commands, agents] = await Promise.all([
          listCommands(engineApi, selectedWorkspaceRoot || undefined),
          (async () => {
            return unwrap(await agentClient.app.agents());
          })()
            .catch(() => []),
        ]);
        setLibraryCommands(libraryCommandsFromSlashOptions(commands));
        setLibraryAgents(libraryAgentsFromEngine(Array.isArray(agents) ? agents : []));
      } catch {
        setLibraryCommands([]);
        setLibraryAgents([]);
      }
    } else {
      setLibraryCommands([]);
      setLibraryAgents([]);
    }
  }, [agentClient, engineApi, selectedWorkspaceRoot]);
  useEffect(() => {
    void loadLibraryLists();
  }, [loadLibraryLists]);

  const handleModelPickerLoadError = useCallback((error: unknown) => {
    toast.error(error instanceof Error ? error.message : t("app.unknown_error"));
  }, []);
  const modelPicker = useModelPicker({
    client: chatEngine.client,
    baseUrl: chatEngine.baseUrl,
    workspaceRoot: selectedWorkspaceRoot,
    onLoadError: handleModelPickerLoadError,
    disabledProviders,
  });
  const { commandPaletteOpen, setCommandPaletteOpen } = useCommandPaletteShortcut(!props.embedded);
  const developerModePaletteItem = useMemo(
    () => settingsDeveloperModePaletteItem(developerMode, () => {
      setCommandPaletteOpen(false);
      toggleDeveloperMode();
    }),
    [developerMode, setCommandPaletteOpen, toggleDeveloperMode],
  );
  const settingsFindPaletteItem = useMemo<PaletteItem>(() => ({
    id: "settings-find.open",
    title: SETTINGS_FIND_LABEL,
    detail: "Search the settings page you have open",
    meta: "Cmd/Ctrl+F",
    searchText: "find search text settings page",
    action: () => {
      setCommandPaletteOpen(false);
      useSettingsFindStore.getState().openFind();
    },
  }), [setCommandPaletteOpen]);
  const paletteSessionOptions = useMemo(
    () => buildCommandPaletteSessions(workspaces, sessionsByWorkspaceId, selectedWorkspaceId),
    [sessionsByWorkspaceId, selectedWorkspaceId, workspaces],
  );
  useEffect(() => {
    if (!modelPicker.open) return;
    void providerAuthStore.refreshProviders();
  }, [modelPicker.open, providerAuthStore]);

  useEffect(() => {
    const refresh = () => setExtensionStateVersion((value) => value + 1);
    window.addEventListener(JIDAI_EXTENSION_STATE_CHANGED, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(JIDAI_EXTENSION_STATE_CHANGED, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  useEffect(() => {
    if (!jidaiClient) {
      setUserEnvKeys([]);
      return;
    }
    let cancelled = false;
    void jidaiClient.listUserEnvKeys()
      .then((response) => { if (!cancelled) setUserEnvKeys(response.keys); })
      .catch(() => { if (!cancelled) setUserEnvKeys([]); });
    return () => { cancelled = true; };
  }, [jidaiClient]);

  const applyLocalProviderPatch = useCallback(async (
    patch: Parameters<JidaiServerClient["patchConfig"]>[1],
    done: { status: string; defaultModel?: { providerID: string; modelID: string } },
  ) => {
    const client = selectedWorkspaceEndpoint?.client ?? jidaiClient;
    const workspaceId = runtimeWorkspaceId?.trim() ?? "";
    if (!client || !workspaceId) {
      setLocalProviderError("Jidai server is not connected for this folder.");
      return;
    }

    setLocalProviderBusy(true);
    setLocalProviderStatus(null);
    setLocalProviderError(null);
    try {
      await client.patchConfig(workspaceId, patch);
      const defaultModel = done.defaultModel;
      if (defaultModel) {
        local.setPrefs((previous) => ({ ...previous, defaultModel, modelVariant: null }));
      }
      reloadCoordinator.markReloadRequired("config", { type: "config", name: "jidai-code.json", action: "updated" });
      try {
        await reloadEngineOrRestartDesktop(client, workspaceId);
      } catch {
      }
      await refreshProviderListQueries(getReactQueryClient());
      try {
        window.dispatchEvent(new CustomEvent("jidai-server-settings-changed"));
      } catch {
      }
      setLocalProviderStatus(done.status);
    } catch (error) {
      setLocalProviderError(describeRouteError(error));
    } finally {
      setLocalProviderBusy(false);
    }
  }, [local, jidaiClient, reloadCoordinator, runtimeWorkspaceId, selectedWorkspaceEndpoint]);

  const installLocalProvider = useCallback(async (input: LocalProviderInstallInput) => {
    const modelId = input.modelId.trim();
    if (!modelId) {
      setLocalProviderError("Model ID is required.");
      return;
    }
    await applyLocalProviderPatch(buildLocalProviderInstallPatch({ ...input, modelId }), {
      status: `Added ${input.name} with ${modelId}.`,
      ...(input.setDefault ? { defaultModel: { providerID: input.providerId, modelID: modelId } } : {}),
    });
  }, [applyLocalProviderPatch]);

  const syncLocalProvider = useCallback(async (input: LocalProviderSyncInput) => {
    if (input.models.length === 0) {
      setLocalProviderError(`${input.name} has no models to sync.`);
      return;
    }
    const count = input.models.length;
    await applyLocalProviderPatch(buildLocalProviderSyncPatch(input), {
      status: `Synced ${count} model${count === 1 ? "" : "s"} from ${input.name}.`,
    });
  }, [applyLocalProviderPatch]);

  useEffect(() => {
    local.setUi((previous) => ({ ...previous, view: "settings", tab: route.tab }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- local is stable via context
  }, [route.tab]);

  useEffect(() => {
    setAppThemeMode(themeMode);
  }, [themeMode]);

  useEffect(() => {
    writeStoredBoolean(SETTINGS_HIDE_TITLEBAR_KEY, hideTitlebar);
  }, [hideTitlebar]);

  const {
    markRouteReady: markBootRouteReady,
    phase: bootPhase,
    routeReady: bootRouteReady,
  } = useBootState();
  const refreshRouteState = useMemo(() => async (options?: { supersede?: boolean }) => {
    const attempt = refreshLifecycleRef.current.begin(options);
    if (!attempt) return;
    setLoading(true);
    let desktopList: WorkspaceList | null = null;
    let desktopWorkspaces = workspacesRef.current;
    try {
      if (isDesktopRuntime()) {
        try {
          desktopList = await workspaceBootstrap();
          desktopWorkspaces = (desktopList.workspaces ?? []).map(mapDesktopWorkspace);
        } catch (error) {
          const message = describeRouteError(error);
          console.error("[settings-route] workspaceBootstrap failed", error);
          recordInspectorEvent("route.workspace_bootstrap.error", {
            route: "settings",
            message,
            preservedWorkspaceCount: workspacesRef.current.length,
          });
          desktopWorkspaces = workspacesRef.current;
        }
      }
      if (!attempt.isCurrent()) return;

      const { normalizedBaseUrl, resolvedToken, resolvedHostToken } = await resolveJidaiConnection();
      if (!attempt.isCurrent()) return;

      if (!normalizedBaseUrl || !resolvedToken) {
        setWorkspaceRegistry(isDesktopRuntime() ? "pending" : "unreachable");
        setJidaiClient(null);
        setBaseUrl("");
        setToken("");
        setWorkspaces(desktopWorkspaces);
        setSessionsByWorkspaceId({});
        setErrorsByWorkspaceId({});
        setLegacySelectedWorkspaceId((current) => {
          const next = current || readActiveWorkspaceId() || resolveWorkspaceListSelectedId(desktopList) || desktopWorkspaces[0]?.id || "";
          writeActiveWorkspaceId(next || null);
          return next;
        });
        return;
      }

      const client = createJidaiServerClient({
        baseUrl: normalizedBaseUrl,
        token: resolvedToken,
        hostToken: resolvedHostToken || undefined,
      });
      const list = await client.listWorkspaces();
      if (!attempt.isCurrent()) return;
      serverActiveWorkspaceIdRef.current = list.activeId ?? "";
      const serverWorkspaceIds = new Set(list.items.map((workspace) => workspace.id));
      const nextWorkspaces = mergeRouteWorkspaces(list.items, desktopWorkspaces);
      const routeWorkspaceServerClientResolver = createWorkspaceServerClientResolver({
        baseUrl: normalizedBaseUrl,
        token: resolvedToken,
      });
      const routedWorkspaceId = routeWorkspaceIdRef.current;
      let selection: Promise<void> | undefined;
      if (routedWorkspaceId && nextWorkspaces.some((workspace) => workspace.id === routedWorkspaceId)) {
        setLegacySelectedWorkspaceId(routedWorkspaceId);
        writeActiveWorkspaceId(routedWorkspaceId);
        lastRequestedRouteWorkspaceIdRef.current = routedWorkspaceId;
        routeWorkspaceSelectionCommitter.request(routedWorkspaceId, async (workspaceId) => {
          await commitRouteWorkspaceSelection({
            workspaceId,
            desktopRuntime: isDesktopRuntime(),
            setDesktopSelected: workspaceSetSelected,
            setDesktopRuntimeActive: workspaceSetRuntimeActive,
            activateWorkspace: async (selectedId) => {
              const workspace = nextWorkspaces.find((item) => item.id === selectedId) ?? null;
              const endpoint = routeWorkspaceServerClientResolver(workspace);
              if (!endpoint) throw new Error(`Workspace endpoint unavailable for ${selectedId}.`);
              if (workspace?.workspaceType === "local" && serverActiveWorkspaceIdRef.current === selectedId) return;
              const registry = client?.baseUrl === endpoint.baseUrl ? client : endpoint.client;
              await registry?.activateWorkspace(endpoint.workspaceId, { persist: true });
              if (workspace?.workspaceType === "local") serverActiveWorkspaceIdRef.current = selectedId;
            },
          });
        });
        selection = routeWorkspaceSelectionCommitter.settled();
        if (!permissionsTabRef.current) await selection;
        if (!attempt.isCurrent()) return;
      }
      void publishSettingsShellAndLoadHistory({
        isCurrent: attempt.isCurrent,
        publishShell: () => {
          setWorkspaceRegistry("listed");
          setJidaiClient(client);
          setBaseUrl(normalizedBaseUrl);
          setToken(resolvedToken);
          setWorkspaces(nextWorkspaces);
          setLegacySelectedWorkspaceId((current) => {
            const preferred = routeWorkspaceIdRef.current || navigationWorkspaceId || current || readActiveWorkspaceId() || "";
            const next = reconcileSelectedWorkspaceId(preferred, list, desktopList, nextWorkspaces);
            writeActiveWorkspaceId(next || null);
            return next;
          });
        },
        loadHistory: async () => {
          await selection;
          if (!attempt.isCurrent()) return [];
          return mapRouteWorkspaceLoads(nextWorkspaces, async (workspace): Promise<{ workspaceId: string; sessions: RouteSession[]; error: string | null }> => {
            const endpoint = routeWorkspaceServerClientResolver(workspace);
            if (!endpoint || !serverWorkspaceIds.has(workspace.id)) {
              return { workspaceId: workspace.id, sessions: [], error: null };
            }
            try {
              const response = await readRouteSessionsWithRetry({
                load: () => listRouteSessions(endpoint),
                retryDelaysMs: [250, 750, 1_500],
              });
              const root = normalizeDirectoryPath(workspace.path ?? "");
              const sessions = root ? response.filter((session) => normalizeDirectoryPath(session?.directory ?? "") === root) : response;
              return { workspaceId: workspace.id, sessions, error: null };
            } catch (error) {
              return { workspaceId: workspace.id, sessions: [], error: describeRouteError(error) };
            }
          });
        },
        publishHistory: (entries) => {
          setSessionsByWorkspaceId(Object.fromEntries(entries.map((entry) => [entry.workspaceId, entry.sessions])));
          setErrorsByWorkspaceId(Object.fromEntries(entries.map((entry) => [entry.workspaceId, entry.error])));
          setWorkspaceConnectionOverrides((current) => {
            const next = { ...current };
            for (const entry of entries) if (next[entry.workspaceId]?.status === "error") delete next[entry.workspaceId];
            return next;
          });
          const sessionWorkspaceId = findSessionWorkspaceId(navigationSessionId, entries);
          if (sessionWorkspaceId && !routeWorkspaceIdRef.current) {
            setLegacySelectedWorkspaceId(sessionWorkspaceId);
            writeActiveWorkspaceId(sessionWorkspaceId);
          }
        },
      }).catch((error) => console.error("[settings-route] session history failed", error));
    } catch (error) {
      if (!attempt.isCurrent()) return;
      const message = describeRouteError(error);
      console.error("[settings-route] refreshRouteState failed", error);
      recordInspectorEvent("route.refresh.error", {
        route: "settings",
        message,
        preservedWorkspaceCount: desktopWorkspaces.length,
      });
      setWorkspaceRegistry(message === "Request timed out." ? "pending" : "unreachable");
      if (!permissionsTabRef.current) {
        notifyAlert({
          kind: "system",
          title: t("notifications.refresh_failed"),
          body: message,
          dedupeKey: "settings-route-refresh",
        });
      }
      if (desktopWorkspaces.length > 0) {
        setWorkspaces(desktopWorkspaces);
        setLegacySelectedWorkspaceId((current) => {
          const next = current || readActiveWorkspaceId() || resolveWorkspaceListSelectedId(desktopList) || desktopWorkspaces[0]?.id || "";
          writeActiveWorkspaceId(next || null);
          return next;
        });
      }
    } finally {
      attempt.finish();
      if (attempt.isCurrent()) {
        setLoading(false);
        markBootRouteReady();
      }
    }
  }, [markBootRouteReady, navigationSessionId, navigationWorkspaceId, routeWorkspaceId]);

  const handleCreatePaletteSession = () => {
    const workspaceId = readActiveWorkspaceId() || selectedWorkspaceId;
    if (workspaceId) openNewSessionDraft({ workspaceId }, navigate);
    else {
      navigate("/session");
    }
  };

  const reloadWorkspaceEngineFromUi = useCallback(async () => {
    const workspaceId = routeStateRef.current.runtimeWorkspaceId?.trim() || selectedWorkspaceId.trim();
    if (!jidaiClient || !workspaceId) {
      toast.error(t("app.error_connect_first"));
      return false;
    }

    await reloadEngineOrRestartDesktop(jidaiClient, workspaceId, refreshRouteState);
    await refreshProviderListQueries(getReactQueryClient());

    try {
      window.dispatchEvent(new CustomEvent("jidai-server-settings-changed"));
    } catch {
    }

    void pollMcpServersAfterReloadRef.current?.();

    return true;
  }, [jidaiClient, refreshRouteState, selectedWorkspaceId]);

  useEffect(() => {
    return reloadCoordinator.registerWorkspaceReloadControls({
      workspaceId: selectedWorkspace?.id || selectedWorkspaceId || "",
      applyLiveChanges: async () => {
        const status = await jidaiClient?.getEngineV2PreviewStatus();
        if (!status?.enabled || !status.chatRouting) return false;
        await refreshProviderListQueries(getReactQueryClient()).catch(() => undefined);
        return true;
      },
      canReloadWorkspaceEngine: () => Boolean(jidaiClient && (selectedWorkspace?.id || selectedWorkspaceId)),
      reloadWorkspaceEngine: reloadWorkspaceEngineFromUi,
      activeSessions: () => activeReloadBlockingSessions,
      stopSession: async (sessionId) => {
        if (!activeClient) return;
        await abortSessionSafe(activeClient, sessionId, undefined, {
          source: "settings.reload_workspace.stop_session",
          initiator: "user",
          reason: "stop active session before workspace engine reload",
        });
      },
    });
  }, [
    activeClient,
    activeReloadBlockingSessions,
    jidaiClient,
    reloadCoordinator,
    reloadWorkspaceEngineFromUi,
    selectedWorkspace?.id,
    selectedWorkspaceId,
  ]);

  useEffect(() => {
    workspacesRef.current = workspaces;
  }, [workspaces]);

  useEffect(() => {
    if (!routeWorkspaceId || lastRequestedRouteWorkspaceIdRef.current === routeWorkspaceId) return;
    if (!workspaces.some((workspace) => workspace.id === routeWorkspaceId)) return;
    setLegacySelectedWorkspaceId(routeWorkspaceId);
    writeActiveWorkspaceId(routeWorkspaceId);
    lastRequestedRouteWorkspaceIdRef.current = routeWorkspaceId;
    routeWorkspaceSelectionCommitter.request(
      routeWorkspaceId,
      (workspaceId) => workspaceSelectionCommitRef.current(workspaceId),
    );
  }, [routeWorkspaceId, workspaces]);

  useEffect(() => {
    const activeWorkspaceIds = new Set(workspaces.map((workspace) => workspace.id));
    setWorkspaceConnectionOverrides((current) => {
      let changed = false;
      const next: Record<string, WorkspaceConnectionState> = {};
      for (const [workspaceId, state] of Object.entries(current)) {
        if (activeWorkspaceIds.has(workspaceId)) {
          next[workspaceId] = state;
        } else {
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [workspaces]);

  useEffect(() => {
    if (jidaiClient) {
      reconnectAttemptedWorkspaceIdRef.current = "";
    }
    if (
      !shouldAttemptDesktopLocalReconnect({
        desktopRuntime: isDesktopRuntime(),
        bootPhase,
        bootRouteReady,
        routeLoading: loading,
        hasClient: Boolean(jidaiClient),
        connectionPending: false,
        workspaceType: selectedWorkspace?.workspaceType ?? null,
      })
    ) {
      return;
    }
    if (!selectedWorkspace) return;
    const workspaceId = selectedWorkspace.id?.trim() ?? "";
    if (!workspaceId || reconnectAttemptedWorkspaceIdRef.current === workspaceId) return;
    reconnectAttemptedWorkspaceIdRef.current = workspaceId;

    void ensureDesktopLocalJidaiConnection({
      route: "settings",
      workspace: selectedWorkspace,
      allWorkspaces: workspaces,
    }).catch((error) => {
      const message = error instanceof Error ? error.message : describeRouteError(error);
      notifyAlert({
        kind: "system",
        title: t("notifications.reconnect_failed"),
        body: message,
        dedupeKey: "server-reconnect",
      });
    });
  }, [bootPhase, bootRouteReady, loading, jidaiClient, selectedWorkspace, workspaces]);

  useEffect(() => {
    setDiscoveryDeadlineReached(false);
    const deadline = window.setTimeout(() => setDiscoveryDeadlineReached(true), SETTINGS_DISCOVERY_TIMEOUT_MS);
    void refreshRouteState({ supersede: true });
    const handleSettingsChange = () => {
      void refreshRouteState({ supersede: true });
    };
    window.addEventListener("jidai-server-settings-changed", handleSettingsChange);
    return () => {
      window.clearTimeout(deadline);
      window.removeEventListener("jidai-server-settings-changed", handleSettingsChange);
    };
  }, [refreshRouteState, discoveryRetry]);

  useEffect(() => {
    if (!jidaiClient || !selectedWorkspaceId) return;
    const workspaceId = routeStateRef.current.runtimeWorkspaceId?.trim() || selectedWorkspaceId;
    let cancelled = false;
    (async () => {
      try {
        const config = await jidaiClient.getConfig(workspaceId);
        if (cancelled) return;
        const compaction = config.engine?.compaction;
        const auto = compaction && typeof compaction === "object" && "auto" in compaction
          ? (compaction as { auto?: boolean }).auto
          : undefined;
        setAutoCompactContext(auto !== false);
        setAutoCompactContextLoaded(true);
      } catch {
        if (!cancelled) setAutoCompactContextLoaded(true);
      }
    })();
    return () => { cancelled = true; };
  }, [jidaiClient, selectedWorkspaceId]);

  const toggleAutoCompactContext = useCallback(async () => {
    if (autoCompactContextBusy) return;
    const workspaceId = routeStateRef.current.runtimeWorkspaceId?.trim() || selectedWorkspaceId;
    if (!jidaiClient || !workspaceId) return;
    const next = !autoCompactContext;
    setAutoCompactContext(next);
    setAutoCompactContextBusy(true);
    try {
      await jidaiClient.patchConfig(workspaceId, {
        engine: { compaction: { auto: next } },
      });
      reloadCoordinator.markReloadRequired("config", {
        type: "config",
        name: "jidai-code.json",
        action: "updated",
      });
    } catch {
      setAutoCompactContext(!next);
    } finally {
      setAutoCompactContextBusy(false);
    }
  }, [autoCompactContext, autoCompactContextBusy, jidaiClient, reloadCoordinator, selectedWorkspaceId]);

  useEffect(() => {
    jidaiServerStore.start();
    connectionsStore.start();
    providerAuthStore.start();
    extensionsStore.start();

    return () => {
      extensionsStore.dispose();
      providerAuthStore.dispose();
      connectionsStore.dispose();
      jidaiServerStore.dispose();
    };
  }, [connectionsStore, extensionsStore, jidaiServerStore, providerAuthStore]);

  useEffect(() => {
    providerAuthStore.syncFromOptions();
  }, [
    providerAuthStore,
    jidaiServerSnapshot.jidaiServerStatus,
    jidaiServerSnapshot.jidaiServerClient,
    jidaiServerSnapshot.jidaiServerHostInfo?.generation,
  ]);

  useEffect(() => {
    jidaiServerStore.syncFromOptions();
    connectionsStore.syncFromOptions();
    providerAuthStore.syncFromOptions();
    extensionsStore.syncFromOptions();
  }, [
    activeClient,
    chatEngine.baseUrl,
    chatEngine.client,
    connectionsStore,
    extensionsStore,
    jidaiServerStore,
    providerAuthStore,
    selectedWorkspace?.id,
    selectedWorkspace?.workspaceType,
    selectedWorkspaceRoot,
  ]);

  useEffect(() => {
    if (!chatEngine.client) {
      setProviders([]);
      setProviderDefaults({});
      setProviderConnectedIds([]);
      setDisabledProviders([]);
      return;
    }
    void providerAuthStore.refreshProviders();
  }, [chatEngine.baseUrl, chatEngine.client, providerAuthStore, selectedWorkspace?.id]);

  useEffect(() => {
    if (activeClient) void connectionsStore.refreshMcpServers();
  }, [activeClient, connectionsStore, selectedWorkspace?.id]);

  const selectedWorkspaceName = selectedWorkspace?.displayNameResolved ?? t("session.workspace_fallback");
  const workspaceOptions = workspaces.map((workspace) => ({
    id: workspace.id,
    name: workspace.displayNameResolved,
    color: workspaceSwatchColor(workspace.id),
  }));
  const selectedWorkspaceColor = workspaceSwatchColor(selectedWorkspaceId);
  const defaultModelLabel = local.prefs.defaultModel
    ? (() => {
        const provider = providers.find((item) => item.id === local.prefs.defaultModel?.providerID);
        const model = provider?.models?.[local.prefs.defaultModel.modelID];
        const providerLabel = provider?.name ?? resolveProviderDisplayName(local.prefs.defaultModel.providerID);
        const modelLabel = model?.name ?? resolveModelDisplayName(local.prefs.defaultModel.modelID);
        return `${providerLabel} - ${modelLabel}`;
      })()
    : t("session.default_model");
  const defaultModelRef = local.prefs.defaultModel
    ? `${local.prefs.defaultModel.providerID}/${local.prefs.defaultModel.modelID}`
    : t("settings.default_label");
  const defaultModelVariantLabel = local.prefs.modelVariant ?? t("settings.default_label");
  const providerStatusLabel = providerConnectedIds.length > 0 ? t("status.connected") : t("status.disconnected_label");
  const providerStatusStyle = providerConnectedIds.length > 0
    ? "bg-green-7/10 text-green-11 border-green-7/20"
    : "bg-gray-4/60 text-gray-11 border-gray-7/50";
  const providerSummary = providerConnectedIds.length > 0
    ? t("status.providers_connected", { count: providerConnectedIds.length })
    : t("settings.no_providers_connected");
  const providerConnectedIdSet = new Set(providerConnectedIds);
  const disabledProviderIdSet = new Set(
    disabledProviders.map((id) => id.trim().toLowerCase()).filter(Boolean),
  );
  const localProviderStates = useLocalProviderEngineStates(
    selectedWorkspaceEndpoint?.client ?? jidaiClient,
    `${providerAuthSnapshot.providerLoadState.status}\n${providerConnectedIds.join("\n")}`,
  );
  const providerAccounts = useProviderAccounts(
    chatEngine.client, selectedWorkspace?.id ?? null, route.tab === "ai" || providerAuthSnapshot.providerAuthModalOpen,
  );
  const connectedProviders = deviceProviders({
    connected: providers.flatMap((provider) =>
      (providerConnectedIdSet.has(provider.id) || !!providerAccounts?.get(provider.id)?.accounts.length) &&
      !disabledProviderIdSet.has(provider.id.trim().toLowerCase())
        ? [{
            id: provider.id,
            name: provider.name ?? provider.id,
            source: provider.source,
          }]
        : [],
    ),
    engine: localProviderStates,
    hidden: disabledProviderIdSet,
    nameFor: (id) => providers.find((provider) => provider.id === id)?.name ?? PROVIDER_LABELS[id.toLowerCase()] ?? id,
  }).map(provider => {
    const access = providerAccounts?.get(provider.id);
    if (!access) return provider;
    const source = access.accounts.length ? provider.source : ("env" as const);
    return { ...provider, ...access, source };
  });
  const hiddenProviders = [...new Set(disabledProviders.map((id) => id.trim()).filter(Boolean))].flatMap((id) =>
    [{ id, name: providers.find((provider) => provider.id === id)?.name ?? PROVIDER_LABELS[id.toLowerCase()] ?? id }],
  );
  const enablementContext = useMemo<EnablementContext>(() => {
    const mcpConfigured = new Set(connectionsSnapshot.mcpServers.map((s) => s.name));
    const connectedProviders = new Set(providerConnectedIds);
    const configuredEnvKeys = new Set(userEnvKeys);

    return {
      mcpStatuses: connectionsSnapshot.mcpStatuses,
      mcpConfigured,
      connectedProviders,
      configuredEnvKeys,
      isToggleEnabled: (ref: string) => {
        const catalog = connectionsStore.quickConnect;
        const match = catalog.find((e: { id?: string; serverName?: string }) => (e.id ?? e.serverName) === ref);
        return match ? isJidaiExtensionEnabled(match) : false;
      },
    };
  }, [connectionsSnapshot, extensionStateVersion, providerConnectedIds, userEnvKeys]);
  const restartExtensionLocalServer = useCallback(async () => {
    if (!isDesktopRuntime()) return false;
    try {
      await jidaiServerRestart({ diagnosticsCause: "settings" });
      await jidaiServerStore.reconnectJidaiServer();
      await refreshRouteState();
      return true;
    } catch {
      return false;
    }
  }, [jidaiServerStore, refreshRouteState]);
  const extensionController = useSettingsExtensionController({
    jidaiServerClient: selectedWorkspaceEndpoint?.client ?? jidaiClient,
    hostJidaiServerClient: jidaiClient,
    enablementContext,
    restartLocalServer: restartExtensionLocalServer,
    localProvider: {
      busy: localProviderBusy,
      status: localProviderStatus,
      error: localProviderError,
      onInstall: installLocalProvider,
      onSync: syncLocalProvider,
    },
  });
  const extensionCatalogPlatform = resolveJidaiExtensionCatalogPlatform(platform.platform, platform.os);
  const quickConnectCatalog = useMemo(
    () => filterJidaiExtensionCatalogForPlatform(connectionsStore.quickConnect, extensionCatalogPlatform),
    [connectionsStore.quickConnect, extensionCatalogPlatform],
  );
  const extensionItems = useMemo(
    () => buildExtensionItems({
      quickConnect: quickConnectCatalog,
      mcpServers: connectionsSnapshot.mcpServers,
      installedSkills: extensionsStore.skills(),
      enablementContext,
      isBuiltInConnected: extensionController.isConnected,
    }),
    [connectionsSnapshot.mcpServers, enablementContext, extensionController.isConnected, extensionsSnapshot, extensionsStore, quickConnectCatalog],
  );
  const readLibrarySkill = useCallback(
    (name: string) => extensionsStore.readSkill(name),
    [extensionsStore],
  );
  const diagnosticsClient = selectedWorkspaceEndpoint?.client ?? jidaiClient;
  const diagnosticsAvailable = Boolean(
    diagnosticsClient
    && runtimeWorkspaceId?.trim()
    && selectedWorkspace,
  );
  const diagnosticsScopeKey = useMemo(() => createOpaqueDiagnosticsScopeKey({
    client: diagnosticsClient,
    workspaceCredential: selectedWorkspaceEndpoint?.token ?? token,
    workspaceId: runtimeWorkspaceId?.trim() ?? "",
    workspaceType: "local",
  }), [diagnosticsClient, runtimeWorkspaceId, selectedWorkspaceEndpoint?.token, token]);
  const runAgentContextDiagnostics = useCallback(async () => {
    const client = selectedWorkspaceEndpoint?.client ?? jidaiClient;
    const workspaceId = runtimeWorkspaceId?.trim() ?? "";
    if (
      !client
      || !workspaceId
      || !selectedWorkspace
    ) {
      throw new Error("Agent diagnostics require a connected workspace.");
    }
    return client.runAgentContextDiagnostics(workspaceId, AGENT_CONTEXT_REQUEST);
  }, [
    jidaiClient,
    runtimeWorkspaceId,
    selectedWorkspace,
    selectedWorkspaceEndpoint,
  ]);
  const routeJidaiStatus = jidaiClient ? "connected" : "disconnected";
  const permissionsWorkspaceState = settingsWorkspaceState({
    registry: workspaceRegistry,
    workspaceFound: Boolean(selectedWorkspace),
    deadlineReached: discoveryDeadlineReached,
  });
  const retryPermissionsDiscovery = () => {
    setWorkspaceRegistry("pending");
    setDiscoveryDeadlineReached(false);
    setDiscoveryRetry((retry) => retry + 1);
  };
  const notFoundRouteError = permissionsWorkspaceState === "missing" && routeWorkspaceId
    ? "Folder was not found. Select a new folder from the sidebar."
    : null;
  useEffect(() => {
    if (notFoundRouteError) {
      notifyAlert({
        kind: "system",
        title: notFoundRouteError,
        dedupeKey: "workspace-not-found",
      });
    }
  }, [notFoundRouteError]);
  const routeJidaiCapabilities: JidaiServerCapabilities | null = jidaiClient
    ? ROUTE_JIDAI_CAPABILITIES
    : null;
  const environmentRuntimeKey = buildJidaiEnvRuntimeKey({
    baseUrl: jidaiServerSnapshot.jidaiServerBaseUrl || jidaiServerSnapshot.jidaiServerUrl,
    pid: jidaiServerSnapshot.jidaiServerHostInfo?.pid ?? null,
    port: jidaiServerSnapshot.jidaiServerHostInfo?.port ?? null,
  });

  const handleApplyEnvironmentChanges = async () => {
    if (!isDesktopRuntime()) {
      throw new Error(t("settings.environment.apply_unavailable"));
    }
    if (activeReloadBlockingSessions.length > 0) {
      throw new Error(t("settings.environment.apply_blocked_active_tasks"));
    }
    if (!selectedWorkspaceRoot) {
      throw new Error(t("settings.environment.apply_no_local_workspace"));
    }
    const workspacePaths = Array.from(
      new Set(
        workspaces.flatMap((workspace) => {
          const path = workspace.path?.trim() ?? "";
          return path ? [path] : [];
        }),
      ),
    );
    const workspacePathSet = new Set(workspacePaths);
    if (!workspacePathSet.has(selectedWorkspaceRoot)) {
      workspacePaths.unshift(selectedWorkspaceRoot);
    }
    await engineStart(selectedWorkspaceRoot, {
      preferSidecar: true,
      runtime: "direct",
      workspacePaths,
      forceRestart: true,
    });
    const reconnected = await jidaiServerStore.reconnectJidaiServer();
    if (!reconnected) {
      await refreshRouteState().catch(() => {});
      return { statusMessage: t("settings.environment.apply_refresh_failed") };
    }
    await refreshRouteState();
  };

  const handleSelectSettingsWorkspace = useCallback((workspaceId: string) => {
    if (workspaceId === selectedWorkspaceId) return;
    setLegacySelectedWorkspaceId(workspaceId);
    writeActiveWorkspaceId(workspaceId);
    lastRequestedRouteWorkspaceIdRef.current = workspaceId;
    routeWorkspaceSelectionCommitter.request(
      workspaceId,
      (selectedId) => workspaceSelectionCommitRef.current(selectedId),
    );
    navigate(
      props.standaloneExtensions
        ? workspaceExtensionsRoute(workspaceId, extensionsPathForRoute(route))
        : workspaceSettingsRoute(workspaceId, settingsPathForRoute(route)),
      { state: location.state },
    );
  }, [location, navigate, props.standaloneExtensions, route, selectedWorkspaceId]);

  const handleOpenRenameWorkspace = useCallback((workspaceId: string) => {
    const workspace = workspaces.find((item) => item.id === workspaceId);
    if (!workspace) return;
    setRenameWorkspaceId(workspaceId);
    setRenameWorkspaceTitle(workspaceLabel(workspace));
  }, [workspaces]);

  const handleSaveRenameWorkspace = useCallback(async () => {
    if (!renameWorkspaceId) return;
    const trimmed = renameWorkspaceTitle.trim();
    if (!trimmed) return;
    setRenameWorkspaceBusy(true);
    try {
      if (!jidaiClient) {
        toast.error("Jidai server is unavailable. Reconnect the server before renaming folders.");
        return;
      }
      await jidaiClient.updateWorkspaceDisplayName(renameWorkspaceId, trimmed);
      setRenameWorkspaceId(null);
      setRenameWorkspaceTitle("");
      await refreshRouteState();
    } catch (error) {
      toast.error("Folder rename failed", {
        description: describeRouteError(error),
      });
    } finally {
      setRenameWorkspaceBusy(false);
    }
  }, [jidaiClient, refreshRouteState, renameWorkspaceId, renameWorkspaceTitle]);

  const handleRevealWorkspace = useCallback(async (workspaceId: string) => {
    const workspace = workspaces.find((item) => item.id === workspaceId);
    const path = workspace?.path?.trim();
    if (!path || !isDesktopRuntime()) return;
    await revealDesktopItemInDir(path).catch(() => undefined);
  }, [workspaces]);

  const handleForgetWorkspace = useCallback(async (workspaceId: string) => {
    if (typeof window !== "undefined") {
      const message = t("workspace_list.remove_confirm") || "Remove this folder from the sidebar?";
      if (!window.confirm(message)) return;
    }
    if (jidaiClient) {
      await jidaiClient.deleteWorkspace(workspaceId).catch(() => undefined);
    }
    if (isDesktopRuntime()) {
      await workspaceForget(workspaceId).catch(() => undefined);
    }
    if (selectedWorkspaceId === workspaceId) {
      const nextWorkspace = workspaces.find((workspace) => workspace.id !== workspaceId);
      const nextId = nextWorkspace?.id ?? "";
      setLegacySelectedWorkspaceId(nextId);
      if (nextId) {
        await workspaceSetSelected(nextId).catch(() => undefined);
      }
    }
    await refreshRouteState();
  }, [jidaiClient, refreshRouteState, selectedWorkspaceId, workspaces]);

  if (route.redirectPath && !props.embedded) {
    const target = props.standaloneExtensions
      ? selectedWorkspaceId
        ? workspaceExtensionsRoute(selectedWorkspaceId, extensionsPathForRoute(route))
        : globalExtensionsRoute(extensionsPathForRoute(route))
      : selectedWorkspaceId
        ? workspaceSettingsRoute(selectedWorkspaceId, route.redirectPath)
        : `/settings/${route.redirectPath}`;
    return <Navigate to={target} replace state={location.state} />;
  }

  if (!props.embedded && !routeWorkspaceId && selectedWorkspaceId) {
    const target = props.standaloneExtensions
      ? workspaceExtensionsRoute(selectedWorkspaceId, extensionsPathForRoute(route))
      : workspaceSettingsRoute(selectedWorkspaceId, settingsPathForRoute(route));
    return <Navigate to={target} replace state={location.state} />;
  }

  const settingsView = (() => {
    switch (route.tab) {
      case "general":
        return (
          <YouView client={jidaiClient} onReportIssue={() => platform.openLink("https://github.com/LABSJIDAI/jidai-agent/issues/new")} />
        );
      case "later":
        return <LaterView client={jidaiClient} workspaceId={selectedWorkspaceId || null} />;
      case "permissions":
        return (
          <SettingsStack>
            <PermissionsRouteStart />
            <AuthorizedFoldersPanel
              workspaceState={permissionsWorkspaceState}
              onRetryDiscovery={retryPermissionsDiscovery}
              jidaiServerClient={selectedWorkspaceEndpoint?.client ?? jidaiClient}
              jidaiServerCapabilities={routeJidaiCapabilities}
              runtimeWorkspaceId={runtimeWorkspaceId}
              selectedWorkspaceRoot={selectedWorkspaceRoot}
              onConfigUpdated={() => {
                setConfigActionStatus(t("settings.config_updated"));
                void providerAuthStore.refreshProviders();
                void connectionsStore.refreshMcpServers();
              }}
            />
            <AlwaysAllowedPanel client={selectedWorkspaceEndpoint?.client ?? jidaiClient} workspaceId={runtimeWorkspaceId} workspaceState={permissionsWorkspaceState} />
            <SandboxPanel
              workspaceState={permissionsWorkspaceState}
              client={selectedWorkspaceEndpoint?.client ?? jidaiClient}
              workspaceId={runtimeWorkspaceId}
              onUpdated={() => {
                void connectionsStore.refreshMcpServers();
              }}
            />
            <RememberedFileSharing />
            <RememberedFileSends client={jidaiClient} />
            <PrivateValues />
          </SettingsStack>
        );
      case "ai":
        return (
          <>
          <AiSettingsView
            key={JSON.stringify([chatEngine.baseUrl, runtimeWorkspaceId])}
            claudeAgent={providerAuthSnapshot.claudeAgent}
            onOpenClaudeAgent={() => handleOpenProviderAuth("claude-agent")}
            runtimeWorkspaceId={runtimeWorkspaceId}
            onReplaceProviderKey={(provider, account) => {
              if (!account && chatEngine.client && isEngineV2Client(chatEngine.client)) {
                void getReactQueryClient().invalidateQueries({ queryKey: ["provider-accounts"] });
                toast.info("Couldn’t identify the saved account. Refreshing AI Providers. Choose the account again.");
                return;
              }
              handleOpenProviderAuth(provider);
              if (account?.method === "key") setReplacement({
                provider, id: account.id, label: account.label, workspace: runtimeWorkspaceId, baseUrl: chatEngine.baseUrl,
              });
            }}
            busy={busy}
            providerAuthBusy={providerAuthSnapshot.providerAuthBusy}
            providerStatusLabel={providerStatusLabel}
            providerStatusStyle={providerStatusStyle}
            providerSummary={providerSummary}
            providerLoadState={chatEngine.client ? providerAuthSnapshot.providerLoadState : { status: "idle", error: null }}
            onRetryProviders={async () => { await providerAuthStore.refreshProviders({ force: true }); }}
            connectedProviders={connectedProviders}
            disconnectingProviderId={null}
            providerConnectError={providerAuthSnapshot.providerAuthError}
            providerDisconnectStatus={configActionStatus}
            providerDisconnectError={null}
            onOpenProviderAuth={() => {
              handleOpenProviderAuth();
            }}
            onDisconnectProvider={async (providerId, credentialID) => {
              const message = await providerAuthStore.disconnectProvider(providerId, credentialID);
              if (typeof message === "string" && message.trim()) {
                setConfigActionStatus(message);
              }
            }}
            canDisconnectProvider={(provider) =>
              localProviderStates.get(provider.id) !== "managed_by_organization" &&
              (!!provider.accounts?.length || provider.source !== "env")
            }
            disabledProviders={chatEngine.client ? hiddenProviders : []}
            enablingProviderId={enablingProviderId}
            onEnableProvider={async (providerId) => {
              setEnablingProviderId(providerId);
              try {
                const message = await providerAuthStore.enableProvider(providerId);
                if (message.trim()) {
                  setConfigActionStatus(message);
                }
              } catch {
              } finally {
                setEnablingProviderId(null);
              }
            }}
            localProviderStates={localProviderStates}
          />
          </>
        );
      case "ollama":
        return (
          <OllamaConfig
            busy={localProviderBusy}
            status={localProviderStatus}
            error={localProviderError}
            onInstall={installLocalProvider}
            onSync={syncLocalProvider}
          />
        );
      case "preferences":
        return (
          <PreferencesView
            busy={busy}
            linkOpenDestination={local.prefs.linkOpenDestination}
            onLinkOpenDestinationChange={(linkOpenDestination) => {
              local.setPrefs((previous) => ({ ...previous, linkOpenDestination, askBeforeOpeningLinks: false }));
            }}
            showThinking={local.prefs.showThinking}
            onToggleShowThinking={() => {
              local.setPrefs((previous) => ({ ...previous, showThinking: !previous.showThinking }));
            }}
            autoCompactContext={autoCompactContext}
            autoCompactContextBusy={autoCompactContextBusy}
            onToggleAutoCompactContext={toggleAutoCompactContext}
            followUpDefault={local.prefs.followUpDefault}
            onFollowUpDefaultChange={(followUpDefault) => {
              local.setPrefs((previous) => ({ ...previous, followUpDefault }));
            }}
            keepAwake={local.prefs.keepAwake}
            onToggleKeepAwake={() => {
              local.setPrefs((previous) => ({ ...previous, keepAwake: !previous.keepAwake }));
            }}
            desktopNotifications={local.prefs.desktopNotifications}
            onDesktopNotificationsChange={(desktopNotifications) => {
              local.setPrefs((previous) => ({ ...previous, desktopNotifications }));
            }}
          />
        );
      case "extensions":
        return (
          <ExtensionsView
            busy={busy}
            hideDescription={props.standaloneExtensions !== true}
            selectedWorkspaceRoot={selectedWorkspaceRoot}
            canUseGlobalScope
            suggestedPlugins={SUGGESTED_PLUGINS}
            extensions={extensionsStore}
            initialSection={route.extensionsSection}
            detailId={route.extensionDetailId ?? null}
            onDetailIdChange={(id, filter) => {
              const section = filter ? sectionForFilter(filter) : "all";
              navigateSettingsPath(id ? `extensions/${encodeURIComponent(id)}` : section === "all" ? "extensions" : `extensions/${section}`);
            }}
            setSectionRoute={(section) => {
              const path = section === "all" ? "extensions" : `extensions/${section}`;
              navigateSettingsPath(path);
            }}
            onRefresh={() => {
              void connectionsStore.refreshMcpServers();
              void extensionsStore.refreshPlugins();
            }}
            mcpView={({ initialFilter, onFilterChange, initialState, pluginsContent, detailId, onDetailIdChange, onRefresh }) => (
              <McpView
                headerActionsTarget={props.libraryHeaderActionsTarget}
                macApps={<MacApps client={jidaiClient} />}
                pluginsContent={pluginsContent}
                busy={busy}
                selectedWorkspaceRoot={selectedWorkspaceRoot}
                mcpServers={connectionsSnapshot.mcpServers}
                mcpStatus={connectionsSnapshot.mcpStatus}
                mcpLastUpdatedAt={connectionsSnapshot.mcpLastUpdatedAt}
                mcpStatuses={connectionsSnapshot.mcpStatuses}
                managedOAuthAvailable={connectionsSnapshot.managedOAuthAvailable}
                mcpConnectingName={connectionsSnapshot.mcpConnectingName}
                quickConnect={extensionItems.quickConnectEntries}
                enablementContext={enablementContext}
                connectMcp={(entry) => {
                  return connectionsStore.connectMcp(entry);
                }}
                configSlotForEntry={extensionController.configSlotForEntry}
                isExtensionConnected={extensionController.isConnected}
                authorizeMcp={(entry) => {
                  void connectionsStore.authorizeMcp(entry);
                }}
                logoutMcpAuth={(name) => connectionsStore.logoutMcpAuth(name)}
                removeMcp={(name) => {
                  void connectionsStore.removeMcp(name);
                }}
                setMcpEnabled={
                  routeJidaiStatus === "connected" && routeJidaiCapabilities?.mcp?.write
                    ? (name, enabled) => connectionsStore.setMcpEnabled(name, enabled)
                    : undefined
                }
                readConfigFile={readMcpConfigFile}
                installedSkills={extensionItems.installedSkills}
                installedCommands={libraryCommands}
                installedAgents={libraryAgents}
                uninstallSkill={(name) => { void extensionsStore.uninstallSkill(name); }}
                readSkill={readLibrarySkill}
                createLibraryItem={(input) => extensionsStore.createLibraryItem(input)}
                onLibraryListsRefresh={loadLibraryLists}
                initialFilter={initialFilter}
                onFilterChange={onFilterChange}
                initialState={initialState}
                detailId={detailId}
                onDetailIdChange={onDetailIdChange}
                onRefresh={onRefresh}
              />
            )}

          />
        );
      case "import":
        return (
          <SettingsStack>
            <ClaudeImportView
              key={runtimeWorkspaceId ?? selectedWorkspaceId}
              client={jidaiClient}
              workspaceId={runtimeWorkspaceId ?? selectedWorkspaceId}
              onOpenSession={(sessionId) => navigate(workspaceSessionRoute(selectedWorkspaceId, sessionId))}
            />
          </SettingsStack>
        );
      case "advanced":
        return (
          <SettingsStack>
            <AdvancedView
              sectionId={route.advancedSection}
              key={runtimeWorkspaceId ?? selectedWorkspaceId}
              busy={busy}
              clientConnected={Boolean(engineApi)}
              engineConnectStatus={null}
              jidaiServerStatus={jidaiServerSnapshot.jidaiServerStatus}
              developerMode={developerMode}
              toggleDeveloperMode={toggleDeveloperMode}
              engineDevModeEnabled={false}
              openDebugDeepLink={async () => ({ ok: false, message: "Debug deep links are not wired into the React settings route yet." })}
              canInspectRuntimeConfig={Boolean(jidaiClient && selectedWorkspaceId)}
              getRuntimeConfigStatus={async () => {
                if (!jidaiClient || !selectedWorkspaceId) {
                  throw new Error("Select a workspace to inspect runtime config.");
                }
                return jidaiClient.getRuntimeConfigStatus(selectedWorkspaceId);
              }}
              engineClient={jidaiClient}
            />
          </SettingsStack>
        );
      case "appearance":
        return (
          <AppearanceView
            busy={busy}
            themeMode={themeMode}
            setThemeMode={setThemeModeState}
            hideTitlebar={hideTitlebar}
            toggleHideTitlebar={() => setHideTitlebar((current) => !current)}
          />
        );
      case "shortcuts":
        return (
          <KeyboardShortcutsView
            client={chatEngine.client}
            baseUrl={chatEngine.baseUrl}
            pickerOptions={modelPicker.options}
            directory={selectedWorkspaceRoot}
            onOpenProviders={() => navigateSettingsPath("ai")}
          />
        );
      case "computer":
        return <ComputerUseView />;
      case "updates":
        return (
          <UpdatesView
            busy={busy}
            webDeployment={platform.platform === "web"}
            appVersion={electronUpdaterState.appVersion}
            updateEnv={electronUpdaterState.updateEnv}
            updateAutoCheck={updateAutoCheck}
            toggleUpdateAutoCheck={() => setUpdateAutoCheck((current) => !current)}
            updateAutoDownload={updateAutoDownload}
            toggleUpdateAutoDownload={() => setUpdateAutoDownload((current) => !current)}
            updateStatus={electronUpdaterState.updateStatus}
            anyActiveRuns={activeReloadBlockingSessions.length > 0}
            checkForUpdates={electronUpdaterState.checkForUpdates}
            downloadUpdate={electronUpdaterState.downloadUpdate}
            installUpdateAndRestart={electronUpdaterState.installUpdateAndRestart}
            releaseChannel={local.prefs.releaseChannel ?? "stable"}
            onReleaseChannelChange={electronUpdaterState.setReleaseChannel}
            alphaChannelSupported={
              isElectronRuntime() &&
              isMacPlatform() &&
              readDesktopDistributionInfo().flavor === "public"
            }
          />
        );
      case "environment":
        return (
          <EnvironmentView
            client={jidaiServerSnapshot.jidaiServerClient}
            onApplyChanges={isDesktopRuntime() ? handleApplyEnvironmentChanges : undefined}
            applyBlocked={activeReloadBlockingSessions.length > 0}
            applyBlockedReason={
              activeReloadBlockingSessions.length > 0
                ? t("settings.environment.apply_blocked_active_tasks")
                : null
            }
            runtimeKey={environmentRuntimeKey}
          />
        );
      case "debug":
        return (
          <DebugView
            key={runtimeWorkspaceId ?? selectedWorkspaceId}
            {...debugViewProps}
            agentContextDiagnostics={{
              scopeKey: diagnosticsScopeKey,
              available: diagnosticsAvailable,
              onRun: runAgentContextDiagnostics,
            }}
          />
        );
      default:
        return null;
    }
  })();

  return (
    <DisabledProvidersContext.Provider value={disabledProviders}>
      {props.standaloneExtensions ? (
        <div data-extensions-main-surface data-settings className="flex h-full min-h-0 w-full flex-col overflow-hidden">
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-5 pb-20 pt-8 lg:pt-14"><div data-keep-off className="mx-auto w-full max-w-[720px]">{settingsView}</div></div>
        </div>
      ) : (
        <SettingsShell
          activeTab={route.tab}
          onSelectTab={(tab) => navigateSettingsPath(tab)}
          developerMode={developerMode}
          selectedWorkspaceId={selectedWorkspaceId}
          selectedWorkspaceName={selectedWorkspaceName}
          selectedWorkspaceColor={selectedWorkspaceColor}
          workspaces={workspaceOptions}
          onSelectWorkspace={handleSelectSettingsWorkspace}
          headerStatus={route.tab === "permissions" && permissionsWorkspaceState !== "connected" && permissionsWorkspaceState !== "disconnected" ? undefined : routeJidaiStatus}
          busyHint={loading && route.tab !== "permissions" ? t("session.loading_detail") : busyLabel}
          onClose={props.onClose ?? (() => navigate(settingsReturnRoute(
            selectedWorkspaceId,
            navigationWorkspaceId,
            navigationSessionId,
          )))}
          compact={props.embedded}
        >
          {settingsView}
        </SettingsShell>
      )}

      <CommandPalette
        engineClient={jidaiClient}
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        developerMode={developerMode}
        onToggleSidebar={toggleSidebar}
        onOpenAutomations={() => navigate(automationsRoute())}
        onCreateNewSession={handleCreatePaletteSession}
        onOpenSession={(workspaceId, sessionId) => {
          navigate(workspaceSessionRoute(workspaceId, sessionId));
        }}
        onOpenSettings={(path = "/settings/general") => {
          const settingsPath = path.replace(/^\/settings\//, "");
          if (props.standaloneExtensions) {
            navigate(
              selectedWorkspaceId
                ? workspaceSettingsRoute(selectedWorkspaceId, settingsPath)
                : `/settings/${settingsPath}`,
            );
            return;
          }
          navigateSettingsPath(settingsPath);
        }}
        onOpenExtensions={(section) => {
          const target = selectedWorkspaceId
            ? workspaceExtensionsRoute(selectedWorkspaceId, section)
            : globalExtensionsRoute(section);
          navigate(target);
        }}
        onOpenModelPicker={() => {
          modelPicker.setQuery("");
          modelPicker.setRecentProviderIds(new Set());
          window.requestAnimationFrame(() => modelPicker.setOpen(true));
        }}
        modelOptions={modelPicker.actionOptions}
        selectedModel={local.prefs.defaultModel ?? undefined}
        selectedModelBehavior={local.prefs.modelVariant ?? null}
        onSelectModel={(next, behavior) => local.setPrefs((prev) => applyDefaultModelPreference(prev, next, behavior))}
        sessions={paletteSessionOptions}
        extraItems={[
          developerModePaletteItem,
          settingsFindPaletteItem,
        ]}
      />

      <ProviderAuthModal
        onOpenLocalModels={() => navigateSettingsPath("ollama")}
        open={providerAuthSnapshot.providerAuthModalOpen}
        loading={false}
        submitting={providerAuthSnapshot.providerAuthBusy}
        error={providerAuthSnapshot.providerAuthError}
        preferredProviderId={providerAuthSnapshot.providerAuthPreferredProviderId}
        providers={providerAuthSnapshot.providerAuthProviders}
        accounts={providerAccounts}
        connectedProviderIds={providerConnectedIds}
        authMethods={providerAuthSnapshot.providerAuthMethods}
        claudeAgent={providerAuthSnapshot.claudeAgent}
        onConnectClaudeAgent={providerAuthStore.connectClaudeAgent}
        onSignInClaudeAgent={providerAuthStore.signInClaudeAgent}
        onCancelClaudeAgentSignIn={providerAuthStore.cancelClaudeAgentSignIn}
        onCheckClaudeAgentInstalled={providerAuthStore.checkClaudeAgentInstalled}
        onSelect={providerAuthStore.startProviderAuth}
        replacing={replacement?.label}
        onSubmitApiKey={(id, key, answers) => {
          if (replacement && (replacement.provider !== id || replacement.workspace !== runtimeWorkspaceId || replacement.baseUrl !== chatEngine.baseUrl)) {
            throw new Error("The workspace or provider changed. Choose the key again.");
          }
          return providerAuthStore.submitProviderApiKey(id, key, answers, replacement?.id);
        }}
        onSubmitOAuth={providerAuthStore.completeProviderAuthOAuth}
        onRefreshProviders={providerAuthStore.refreshProviders}
        onClose={() => {
          setReplacement(null);
          providerAuthStore.closeProviderAuthModal();
        }}
      />
      <RenameWorkspaceModal
        open={renameWorkspaceId !== null}
        title={renameWorkspaceTitle}
        busy={renameWorkspaceBusy}
        canSave={!renameWorkspaceBusy && renameWorkspaceTitle.trim().length > 0}
        onClose={() => {
          if (renameWorkspaceBusy) return;
          setRenameWorkspaceId(null);
          setRenameWorkspaceTitle("");
        }}
        onSave={() => void handleSaveRenameWorkspace()}
        onTitleChange={setRenameWorkspaceTitle}
      />
      <ConnectionsModals
        client={chatEngine.client}
        projectDir={selectedWorkspaceRoot}
        reloadBlocked={activeReloadBlockingSessions.length > 0}
        activeSessions={activeReloadBlockingSessions}
        onForceStopSession={async (sessionId) => {
          if (!activeClient) return;
          await abortSessionSafe(activeClient, sessionId, undefined, {
            source: "settings.connections.force_stop_session",
            initiator: "user",
            reason: "force stop active session from connections modal",
          });
        }}
        onReloadEngine={reloadCoordinator.reloadWorkspaceEngine}
        modalState={{
          mcpAuthModalOpen: connectionsSnapshot.mcpAuthModalOpen,
          mcpAuthEntry: connectionsSnapshot.mcpAuthEntry,
          mcpAuthNeedsReload: connectionsSnapshot.mcpAuthNeedsReload,
        }}
        onCloseMcpAuthModal={() => connectionsStore.closeMcpAuthModal()}
        onMcpAuthenticated={(name) => connectionsStore.recordMcpAuthenticated(name)}
        onCompleteMcpAuthModal={() => connectionsStore.completeMcpAuthModal()}
      />
      <ModelPickerModal
        open={modelPicker.open}
        options={modelPicker.options}
        knownOptions={modelPicker.knownOptions}
        disabledProviders={disabledProviders}
                query={modelPicker.query}
        setQuery={modelPicker.setQuery}
        currentBehaviorValue={local.prefs.modelVariant ?? null}
        current={
          local.prefs.defaultModel ?? { providerID: "", modelID: "" }
        }
        onSelect={(next: ModelRef) => {
          local.setPrefs((prev) => applyDefaultModelPreference(prev, next));
          modelPicker.setOpen(false);
        }}
        onBehaviorChange={(_model, value) => local.setPrefs((previous) => ({ ...previous, modelVariant: value }))}
        catalogState={modelPicker.catalogState}
        onOpenSettings={() => {
          modelPicker.setOpen(false);
          return navigateSettingsPath("ai");
        }}
        onOpenProviderSettings={() => navigateSettingsPath("ai")}
        onClose={() => modelPicker.setOpen(false)}
      />
    </DisabledProvidersContext.Provider>
  );
}

export function SettingsRoute() {
  return <SettingsSurface />;
}

export function SettingsSurface(props: SettingsSurfaceProps) {
  return <SettingsRouteContent {...props} />;
}
