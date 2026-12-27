/** @jsxImportSource react */
import { useEffect, useId, useReducer, useRef, useState, type ReactNode, type SetStateAction } from "react";
import { createPortal } from "react-dom";
import { toast } from "@/components/ui/sonner";
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  Code2,
  ExternalLink,
  FolderOpen,
  Info,
  Loader2,
  Plus,
  Power,
  Settings2,
  TriangleAlert,
} from "@/brand/icons";

import { getMcpServerName, type McpDirectoryInfo } from "../../../../app/constants";
import { evaluateEnablement } from "../../../../app/enablement";
import type { EnablementResult } from "../../../../app/extensions";
import { ExtensionCard } from "../../../design-system/extension-card";
import { ExtensionDetailModal } from "../../../design-system/extension-detail-modal";
import { LibraryBreadcrumbs, type LibraryBreadcrumb } from "../../../design-system/library-breadcrumbs";
import {
  type ExtensionInventoryGroup,
} from "../extension-items";
import {
  extensionFilterLabel,
  isLibraryMcpDirectoryEntry,
  matchesExtensionFilter,
  primaryLibraryFilter,
  taxonomyForDirectoryEntry,
  type ExtensionInventoryFilter,
  type ExtensionInventoryState,
  type ExtensionTaxonomy,
} from "../extension-taxonomy";
import { RefreshButton } from "../settings-section";
import { SettingsListSearchInput } from "../settings-list";
import {
  openDesktopPath,
  readEngineConfig,
  revealDesktopItemInDir,
  type EngineConfigFile,
} from "../../../../app/lib/desktop";
import {
  getMcpIdentityKey,
  normalizeMcpSlug,
} from "../../../../app/mcp";
import type { McpServerEntry, McpStatusMap } from "../../../../app/types";
import { isDesktopRuntime, isWindowsPlatform } from "../../../../app/utils";
import { t } from "../../../../i18n";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ConfirmModal } from "../../../design-system/modals/confirm-modal";
import { AddMcpModal } from "../../connections/modals/add-mcp-modal";
import type { McpConnectResult } from "../../connections/store";
import {
  isJidaiExtensionEnabled,
  isJidaiExtensionHidden,
  JIDAI_EXTENSION_STATE_CHANGED,
  setJidaiExtensionEnabled,
  setJidaiExtensionHidden,
} from "../extension-state";
import {
  initialMcpViewLocalState,
  mcpViewLocalReducer,
  type ConfigScope,
  type McpViewLocalState,
} from "./mcp-view-state";
import {
  libraryAgentDetailId,
  libraryCommandDetailId,
  libraryCommandTriggers,
  parseLibraryAgentDetailId,
  parseLibraryCommandDetailId,
  type CreateLibraryItemInput,
  type LibraryAddKind,
  type LibraryAgentItem,
  type LibraryCommandItem,
} from "../library";
import {
  type LibrarySection,
} from "../library-sharing";
import { libraryChatDraft, type LibraryChat } from "../library-chat";
import { useStartSeededChat } from "../../../shell/use-start-seeded-chat";
import { AddLibraryItemPage } from "./add-library-item-page";
import { LibraryAddControl } from "./library-add-control";

const LIBRARY_FILTERS: ExtensionInventoryFilter[] = ["all", "connection", "skill"];

export type ReactMcpStatus =
  | "connected"
  | "needs_auth"
  | "reconnect_required"
  | "needs_client_registration"
  | "failed"
  | "disabled"
  | "disconnected";

export type SkillItem = {
  name: string;
  description?: string;
  trigger?: string;
  path: string;
  content?: string;
};

const getSkillHiddenId = (skill: SkillItem) => `skill:${skill.name}`;

export type McpViewProps = {
  busy: boolean;
  selectedWorkspaceRoot: string;
  installedSkills?: SkillItem[];
  installedCommands?: LibraryCommandItem[];
  installedAgents?: LibraryAgentItem[];
  uninstallSkill?: (name: string) => void;
  readSkill?: (name: string) => Promise<{ content: string } | null>;
  readConfigFile?: (scope: "project" | "global") => Promise<EngineConfigFile | null>;
  mcpServers: McpServerEntry[];
  mcpStatus: string | null;
  mcpLastUpdatedAt: number | null;
  mcpStatuses: McpStatusMap;
  mcpConnectingName: string | null;
  managedOAuthAvailable?: boolean;
  quickConnect: McpDirectoryInfo[];
  connectMcp: (entry: McpDirectoryInfo) => Promise<McpConnectResult>;
  authorizeMcp: (entry: McpServerEntry) => void;
  logoutMcpAuth: (name: string) => Promise<void> | void;
  removeMcp: (name: string) => void;
  setMcpEnabled?: (name: string, enabled: boolean) => Promise<void> | void;
  configSlotForEntry?: (entry: McpDirectoryInfo) => React.ReactNode | null;
  isExtensionConnected?: (entry: McpDirectoryInfo) => boolean;
  enablementContext?: import("../../../../app/enablement").EnablementContext;
  initialFilter?: ExtensionInventoryFilter;
  onFilterChange?: (filter: ExtensionInventoryFilter) => void;
  initialState?: ExtensionInventoryState;
  detailId?: string | null;
  onDetailIdChange?: (id: string | null, filter?: ExtensionInventoryFilter) => void;
  createLibraryItem?: (input: CreateLibraryItemInput) => Promise<string>;
  onLibraryListsRefresh?: () => Promise<void> | void;
  onRefresh?: () => void;
  /** Mail and Calendar of this Mac, which need no address and no key. */
  macApps?: ReactNode;
  headerActionsTarget?: HTMLDivElement | null;
  pluginsContent?: ReactNode;
};

const friendlyStatus = (status: ReactMcpStatus) => {
  switch (status) {
    case "connected":
      return t("mcp.friendly_status_ready");
    case "needs_auth":
    case "needs_client_registration":
      return t("mcp.friendly_status_needs_signin");
    case "reconnect_required":
      return t("mcp.friendly_status_reconnect_required");
    case "disabled":
      return t("mcp.friendly_status_paused");
    case "disconnected":
      return t("mcp.friendly_status_offline");
    default:
      return t("mcp.friendly_status_issue");
  }
};

function extensionResourceLabels(entry: McpDirectoryInfo) {
  return entry.extensionManifest?.resources.map((resource) => resource.label ?? resource.id) ?? [];
}

function extensionContributionLabels(entry: McpDirectoryInfo) {
  return entry.extensionManifest?.contributions?.map((contribution) => contribution.label ?? contribution.ref ?? contribution.type) ?? [];
}

function isToggleOnlyExtension(entry: McpDirectoryInfo) {
  if (entry.kind !== "extension") return false;
  return entry.extensionManifest?.contributions?.some((contribution) =>
    contribution.type === "session-side-panel" || contribution.type === "session-rail-item"
  ) === true;
}

type ExtensionDetailTarget =
  | { kind: "entry"; entry: McpDirectoryInfo }
  | { kind: "skill"; skill: SkillItem }
  | { kind: "command"; command: LibraryCommandItem }
  | { kind: "agent"; agent: LibraryAgentItem }
  | { kind: "server"; entry: McpServerEntry };

function extensionDetailIdForTarget(target: ExtensionDetailTarget): string {
  switch (target.kind) {
    case "entry":
      return getMcpIdentityKey(target.entry);
    case "skill":
      return `skill:${target.skill.name}`;
    case "command":
      return libraryCommandDetailId(target.command);
    case "agent":
      return libraryAgentDetailId(target.agent);
    case "server":
      return `server:${target.entry.name}`;
  }
}

function resolveExtensionDetailTarget(
  detailId: string,
  lists: {
    quickConnect: McpDirectoryInfo[];
    skills: SkillItem[];
    commands: LibraryCommandItem[];
    agents: LibraryAgentItem[];
    servers: McpServerEntry[];
  },
): ExtensionDetailTarget | null {
  if (detailId.startsWith("skill:")) {
    const name = detailId.slice("skill:".length);
    const skill = lists.skills.find((entry) => entry.name === name);
    return skill ? { kind: "skill", skill } : null;
  }
  const commandId = parseLibraryCommandDetailId(detailId);
  if (commandId) {
    const command = lists.commands.find((entry) => entry.id === commandId || entry.name === commandId);
    return command ? { kind: "command", command } : null;
  }
  const agentName = parseLibraryAgentDetailId(detailId);
  if (agentName) {
    const agent = lists.agents.find((entry) => entry.name === agentName);
    return agent ? { kind: "agent", agent } : null;
  }
  if (detailId.startsWith("server:")) {
    const name = detailId.slice("server:".length);
    const entry = lists.servers.find((item) => item.name === name);
    return entry ? { kind: "server", entry } : null;
  }
  const entry = lists.quickConnect.find((item) =>
    getMcpIdentityKey(item) === detailId
    || item.id === detailId
    || item.name === detailId,
  );
  return entry ? { kind: "entry", entry } : null;
}

type LibraryScreen = "list" | "create";

export function McpView(props: McpViewProps) {
  const useRoutedDetail = typeof props.onDetailIdChange === "function";
  const [detailTarget, setDetailTarget] = useState<ExtensionDetailTarget | null>(null);
  const [mcpConnectFailure, setMcpConnectFailure] = useState<{ id: string; message: string } | null>(null);
  const [detailSkillContent, setDetailSkillContent] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ExtensionInventoryFilter>(primaryLibraryFilter(props.initialFilter));
  const [onlyNeedsSignIn, setOnlyNeedsSignIn] = useState(props.initialState === "needs_signin");
  const [screen, setScreen] = useState<LibraryScreen>("list");
  const [, setExtensionStateVersion] = useState(0);

  const [localState, dispatchLocal] = useReducer(
    mcpViewLocalReducer,
    initialMcpViewLocalState,
  );
  const {
    logoutOpen,
    logoutTarget,
    logoutBusy,
    removeOpen,
    removeTarget,
    configScope,
    projectConfig,
    globalConfig,
    configError,
    revealBusy,
    showAdvanced,
    addMcpModalOpen,
    togglingMcp,
  } = localState;
  const setLocal = <K extends keyof McpViewLocalState>(
    key: K,
    value: SetStateAction<McpViewLocalState[K]>,
  ) => dispatchLocal({ type: "set", key, value });
  const setLogoutOpen = (value: SetStateAction<boolean>) => setLocal("logoutOpen", value);
  const setLogoutTarget = (value: SetStateAction<string | null>) => setLocal("logoutTarget", value);
  const setLogoutBusy = (value: SetStateAction<boolean>) => setLocal("logoutBusy", value);
  const setRemoveOpen = (value: SetStateAction<boolean>) => setLocal("removeOpen", value);
  const setRemoveTarget = (value: SetStateAction<string | null>) => setLocal("removeTarget", value);
  const setConfigScope = (value: SetStateAction<ConfigScope>) => setLocal("configScope", value);
  const setConfigError = (value: SetStateAction<string | null>) => setLocal("configError", value);
  const setRevealBusy = (value: SetStateAction<boolean>) => setLocal("revealBusy", value);
  const setShowAdvanced = (value: SetStateAction<boolean>) => setLocal("showAdvanced", value);
  const setAddMcpModalOpen = (value: SetStateAction<boolean>) => setLocal("addMcpModalOpen", value);
  const setTogglingMcp = (value: SetStateAction<string | null>) => setLocal("togglingMcp", value);
  const configRequestId = useRef(0);

  const quickConnectList = props.quickConnect;
  const installedSkills = props.installedSkills ?? [];
  const installedCommands = props.installedCommands ?? [];
  const installedAgents = props.installedAgents ?? [];
  const libraryDetailLists = {
    quickConnect: quickConnectList,
    skills: installedSkills,
    commands: installedCommands,
    agents: installedAgents,
    servers: props.mcpServers,
  };
  const routedTarget = useRoutedDetail && props.detailId
    ? resolveExtensionDetailTarget(props.detailId, libraryDetailLists)
    : null;
  const activeTarget = useRoutedDetail ? routedTarget : detailTarget;
  const detailEntry = activeTarget?.kind === "entry" ? activeTarget.entry : null;
  const detailSkill = activeTarget?.kind === "skill" ? activeTarget.skill : null;
  const detailCommand = activeTarget?.kind === "command" ? activeTarget.command : null;
  const detailAgent = activeTarget?.kind === "agent" ? activeTarget.agent : null;
  const detailServer = activeTarget?.kind === "server" ? activeTarget.entry : null;
  const detailPresentation = useRoutedDetail ? "page" : "dialog";
  const setInventoryFilter = (nextFilter: ExtensionInventoryFilter) => {
    setFilter(nextFilter);
    props.onFilterChange?.(nextFilter);
  };
  const toggleNeedsSignIn = () => {
    const next = !onlyNeedsSignIn;
    setOnlyNeedsSignIn(next);
  };
  const addControl = (
    <LibraryAddControl
      kinds={["workspace-mcp", "skill"]}
      variant="default"
      onSelect={(kind) => handleAddKind(kind)}
    />
  );
  const startSeededChat = useStartSeededChat();
  const chatWith = (chat: LibraryChat) => {
    const draft = libraryChatDraft(chat);
    return draft ? () => startSeededChat(draft) : undefined;
  };
  const refreshLibrary = () => {
    void props.onLibraryListsRefresh?.();
    props.onRefresh?.();
  };

  const handleAddKind = (kind: LibraryAddKind) => {
    if (kind === "workspace-mcp") setAddMcpModalOpen(true);
    else if (kind === "skill") setScreen("create");
  };

  const handleCreateSkill = async (input: CreateLibraryItemInput) => {
    if (!props.createLibraryItem) {
      throw new Error(t("common.something_went_wrong"));
    }
    await props.createLibraryItem(input);
    setScreen("list");
    setFilter("skill");
    refreshLibrary();
    toast.success(t("extensions.toast_skill_saved"));
  };

  const closeDetailToFilter = (nextFilter: ExtensionInventoryFilter) => {
    setDetailTarget(null);
    setDetailSkillContent(null);
    setMcpConnectFailure(null);
    setFilter(nextFilter);
    props.onDetailIdChange?.(null, nextFilter);
  };
  const closeDetail = () => closeDetailToFilter(filter);

  const openDetail = (target: ExtensionDetailTarget) => {
    setDetailTarget(target);
    setMcpConnectFailure(null);
    if (target.kind === "skill") {
      setDetailSkillContent(target.skill.content ?? null);
      if (!target.skill.content && props.readSkill) {
        void props.readSkill(target.skill.name).then((result) => {
          if (result?.content) {
            setDetailSkillContent(result.content);
          }
        });
      }
    } else {
      setDetailSkillContent(null);
    }
    props.onDetailIdChange?.(extensionDetailIdForTarget(target));
  };

  useEffect(() => {
    if (props.detailId) return;
    setFilter(primaryLibraryFilter(props.initialFilter));
  }, [props.initialFilter, props.detailId]);

  useEffect(() => {
    if (!useRoutedDetail) return;
    const detailId = props.detailId ?? null;
    if (!detailId) {
      setDetailTarget(null);
      setDetailSkillContent(null);
      return;
    }
    const resolved = resolveExtensionDetailTarget(detailId, libraryDetailLists);
    setDetailTarget(resolved);
    if (resolved?.kind === "skill") {
      setDetailSkillContent(resolved.skill.content ?? null);
      if (!resolved.skill.content && props.readSkill) {
        void props.readSkill(resolved.skill.name).then((result) => {
          if (result?.content) {
            setDetailSkillContent(result.content);
          }
        });
      }
    } else {
      setDetailSkillContent(null);
    }
  }, [
    useRoutedDetail,
    props.detailId,
    props.readSkill,
    quickConnectList,
    installedSkills,
    installedCommands,
    installedAgents,
  ]);

  useEffect(() => {
    if (useRoutedDetail) return;
    if (detailEntry && !quickConnectList.includes(detailEntry)) {
      setDetailTarget(null);
    }
  }, [useRoutedDetail, detailEntry, quickConnectList]);

  useEffect(() => {
    setMcpConnectFailure((current) =>
      current && (!detailEntry || current.id !== getMcpIdentityKey(detailEntry)) ? null : current
    );
  }, [detailEntry]);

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
    const root = props.selectedWorkspaceRoot.trim();
    const nextId = configRequestId.current + 1;
    configRequestId.current = nextId;
    const readConfig = props.readConfigFile;
    const canReadDesktopConfig = isDesktopRuntime();

    if (!readConfig && !canReadDesktopConfig) {
      dispatchLocal({ type: "configUnavailable" });
      return;
    }

    void (async () => {
      try {
        setConfigError(null);
        const [project, global] = await Promise.all([
          root
            ? readConfig
              ? readConfig("project")
              : canReadDesktopConfig
              ? readEngineConfig("project", root)
              : Promise.resolve(null)
            : Promise.resolve(null),
          readConfig
            ? readConfig("global")
            : canReadDesktopConfig
            ? readEngineConfig("global", root)
            : Promise.resolve(null),
        ]);
        if (nextId !== configRequestId.current) return;
        dispatchLocal({
          type: "configLoaded",
          project: project as EngineConfigFile | null,
          global: global as EngineConfigFile | null,
        });
      } catch (error) {
        if (nextId !== configRequestId.current) return;
        dispatchLocal({
          type: "configLoadError",
          error: error instanceof Error ? error.message : t("mcp.config_load_failed"),
        });
      }
    })();
  }, [props.readConfigFile, props.selectedWorkspaceRoot]);

  const activeConfig = configScope === "project" ? projectConfig : globalConfig;

  const revealLabel = isWindowsPlatform()
    ? t("mcp.open_file")
    : t("mcp.reveal_in_finder");

  const canRevealConfig =
    isDesktopRuntime() &&
    !revealBusy &&
    !(configScope === "project" && !props.selectedWorkspaceRoot.trim()) &&
    Boolean(activeConfig?.exists);

  const resolveQuickConnectMatch = (name: string) =>
    quickConnectList.find((candidate) => {
      const candidateKey = getMcpIdentityKey(candidate);
      return (
        candidateKey === name ||
        candidate.name === name ||
        normalizeMcpSlug(candidate.name) === name
      );
    });

  const displayName = (name: string) => resolveQuickConnectMatch(name)?.name ?? name;

  const quickConnectStatus = (entry: McpDirectoryInfo) =>
    props.mcpStatuses[getMcpIdentityKey(entry)];

  const isQuickConnectConfigured = (entry: McpDirectoryInfo) =>
    props.mcpServers.some((server) => server.name === getMcpIdentityKey(entry));

  const localServers = props.mcpServers.filter((entry) => {
    const match = resolveQuickConnectMatch(entry.name);
    return !match || isLibraryMcpDirectoryEntry(match);
  });

  const libraryDirectoryEntries = quickConnectList.filter((entry) =>
    isLibraryMcpDirectoryEntry(entry) && !isQuickConnectConfigured(entry));

  const isMcpBackedExtension = (entry: McpDirectoryInfo) =>
    entry.kind === "extension" && Boolean(entry.type || entry.command?.length || entry.url);

  const enablementForEntry = (entry: McpDirectoryInfo): { active: boolean; results: EnablementResult[] } | null => {
    const manifest = entry.extensionManifest;
    if (manifest?.enablement && props.enablementContext) {
      return evaluateEnablement(manifest.enablement, props.enablementContext);
    }
    return null;
  };

  const isEntryConfigured = (entry: McpDirectoryInfo) => {
    const result = enablementForEntry(entry);
    if (result) return result.active;
    if (isToggleOnlyExtension(entry)) return isJidaiExtensionEnabled(entry);
    if (entry.kind === "extension" && !isMcpBackedExtension(entry)) return props.isExtensionConnected?.(entry) ?? false;
    return isQuickConnectConfigured(entry);
  };

  const supportsOauth = (entry: McpServerEntry) =>
    Boolean(entry.managedOAuth) || (entry.config.type === "remote" && entry.config.oauth !== false);

  const resolveStatus = (entry: McpServerEntry): ReactMcpStatus => {
    if (entry.config.enabled === false) return "disabled";
    const resolved = props.mcpStatuses[entry.name];
    return resolved?.status ?? "disconnected";
  };

  const requestLogout = (name: string) => {
    if (!name.trim()) return;
    setLogoutTarget(name);
    setLogoutOpen(true);
  };

  const confirmLogout = async () => {
    const name = logoutTarget;
    if (!name || logoutBusy) return;
    setLogoutBusy(true);
    try {
      await props.logoutMcpAuth(name);
    } finally {
      setLogoutBusy(false);
      setLogoutOpen(false);
      setLogoutTarget(null);
    }
  };

  const revealConfig = async () => {
    if (!isDesktopRuntime() || revealBusy) return;
    const root = props.selectedWorkspaceRoot.trim();

    if (configScope === "project" && !root) {
      setConfigError(t("mcp.pick_workspace_error"));
      return;
    }

    setRevealBusy(true);
    setConfigError(null);
    try {
      const resolved = props.readConfigFile
        ? await props.readConfigFile(configScope)
        : await readEngineConfig(configScope, root);
      const configFile = resolved as EngineConfigFile | null;
      if (!configFile) {
        throw new Error(t("mcp.config_load_failed"));
      }
      if (isWindowsPlatform()) {
        await openDesktopPath(configFile.path);
      } else {
        await revealDesktopItemInDir(configFile.path);
      }
    } catch (error) {
      setConfigError(
        error instanceof Error ? error.message : t("mcp.reveal_config_failed"),
      );
    } finally {
      setRevealBusy(false);
    }
  };

  const detailCategory = filter !== "all" ? filter
    : detailSkill || detailCommand || detailAgent ? "skill"
    : detailServer ? "connection"
    : "all";
  const detailBreadcrumbs: LibraryBreadcrumb[] = [
    { label: t("extensions.title"), onClick: () => closeDetailToFilter("all") },
    ...(detailCategory !== "all"
      ? [{ label: extensionFilterLabel(detailCategory), onClick: () => closeDetailToFilter(detailCategory) }]
      : []),
  ];

  const detailPanels = (
    <>
      {detailEntry ? (() => {
        const extensionConfigSlot = props.configSlotForEntry?.(detailEntry) ?? null;
        const hasConfigSlot = extensionConfigSlot !== null;
        const hidden = isJidaiExtensionHidden(detailEntry);
        const isConnected = isToggleOnlyExtension(detailEntry)
          ? isJidaiExtensionEnabled(detailEntry)
          : detailEntry.kind === "extension" && !isMcpBackedExtension(detailEntry)
          ? props.isExtensionConnected?.(detailEntry) ?? false
          : isQuickConnectConfigured(detailEntry);
        return (
          <ExtensionDetailModal
            open={!!detailEntry}
            onClose={closeDetail}
            presentation={detailPresentation}
            breadcrumbs={detailBreadcrumbs}
            backLabel={t("extensions.title")}
            name={detailEntry.name}
            description={detailEntry.description}
            iconSlug={detailEntry.iconSlug}
            iconSrc={detailEntry.iconSrc}
            taxonomy={taxonomyForDirectoryEntry(detailEntry)}
            connected={isConnected}
            connecting={props.mcpConnectingName === detailEntry.name}
            errorInfo={mcpConnectFailure?.id === getMcpIdentityKey(detailEntry) ? mcpConnectFailure.message : null}
            hidden={hidden}
            preview={detailEntry.preview}
            setupInstructions={detailEntry.extensionManifest?.setup?.instructions}
            resourceLabels={extensionResourceLabels(detailEntry)}
            contributionLabels={extensionContributionLabels(detailEntry)}
            url={typeof detailEntry.url === "string" ? detailEntry.url : undefined}
            oauth={detailEntry.oauth}
            configSlot={extensionConfigSlot}
            showEnablementCard
            onConnect={isToggleOnlyExtension(detailEntry) ? () => {
              setJidaiExtensionEnabled(detailEntry, true);
              closeDetail();
            } : hasConfigSlot ? undefined : async () => {
              setMcpConnectFailure(null);
              const result = await props.connectMcp(detailEntry);
              if (result.ok) {
                closeDetail();
                return;
              }
              setMcpConnectFailure({
                id: getMcpIdentityKey(detailEntry),
                message: result.error.trim() ? result.error : t("mcp.connect_failed"),
              });
            }}
            onUninstall={isToggleOnlyExtension(detailEntry) && isConnected ? () => {
              setJidaiExtensionEnabled(detailEntry, false);
            } : isQuickConnectConfigured(detailEntry) ? () => {
              const slug = getMcpIdentityKey(detailEntry);
              props.removeMcp(slug);
              closeDetail();
            } : undefined}
            onChat={chatWith({ connectors: [detailEntry.name] })}
            onHide={() => setJidaiExtensionHidden(detailEntry, true)}
            onShow={() => setJidaiExtensionHidden(detailEntry, false)}
          />
        );
      })() : null}

      {detailSkill ? (() => {
        const hidden = isJidaiExtensionHidden(getSkillHiddenId(detailSkill));
        return (
          <ExtensionDetailModal
            open={!!detailSkill}
            onClose={closeDetail}
            presentation={detailPresentation}
            breadcrumbs={detailBreadcrumbs}
            backLabel={t("extensions.title")}
            name={detailSkill.name}
            description={detailSkill.description ?? "Installed skill"}
            taxonomy="skill"
            connected={true}
            hidden={hidden}
            path={detailSkill.path}
            sourceLabel={detailSkill.path}
            triggers={detailSkill.trigger ? [detailSkill.trigger] : []}
            triggerHint={t("extensions.detail_triggers_skill_hint")}
            openFileLabel={t("extensions.detail_open_skill")}
            contentPreview={detailSkillContent ?? undefined}
            onReveal={detailSkill.path ? () => {
              void revealDesktopItemInDir(detailSkill.path);
            } : undefined}
            onUninstall={props.uninstallSkill ? () => {
              props.uninstallSkill?.(detailSkill.name);
              closeDetail();
            } : undefined}
            onChat={chatWith({ skills: [detailSkill] })}
            onHide={() => setJidaiExtensionHidden(getSkillHiddenId(detailSkill), true)}
            onShow={() => setJidaiExtensionHidden(getSkillHiddenId(detailSkill), false)}
          />
        );
      })() : null}

      {detailCommand ? (
        <ExtensionDetailModal
          open={true}
          onClose={closeDetail}
          presentation={detailPresentation}
          breadcrumbs={detailBreadcrumbs}
          backLabel={t("extensions.title")}
          name={`/${detailCommand.name}`}
          description={detailCommand.description ?? t("extensions.detail_source_composer")}
          taxonomy="command"
          connected={true}
          sourceLabel={t("extensions.detail_source_composer")}
          triggers={libraryCommandTriggers(detailCommand)}
          triggerHint={t("extensions.detail_triggers_command_hint")}
          contentPreview={detailCommand.template}
          facts={[
            { label: t("extensions.detail_fact_slash"), value: `/${detailCommand.name}` },
            ...(detailCommand.agent ? [{ label: t("extensions.detail_fact_agent"), value: detailCommand.agent }] : []),
            ...(detailCommand.model ? [{ label: t("extensions.detail_fact_model"), value: detailCommand.model }] : []),
          ]}
          onChat={() => startSeededChat(`/${detailCommand.name} `)}
        />
      ) : null}

      {detailAgent ? (
        <ExtensionDetailModal
          open={true}
          onClose={closeDetail}
          presentation={detailPresentation}
          breadcrumbs={detailBreadcrumbs}
          backLabel={t("extensions.title")}
          name={detailAgent.name}
          description={detailAgent.description ?? t("extensions.detail_source_composer")}
          taxonomy="agent"
          connected={true}
          sourceLabel={detailAgent.native ? t("extensions.detail_native_agent") : t("extensions.detail_workspace_agent")}
          triggers={[t("extensions.detail_agent_trigger")]}
          triggerHint={t("extensions.detail_triggers_agent_hint")}
          contentPreview={detailAgent.prompt}
          facts={[
            ...(detailAgent.mode ? [{ label: t("extensions.detail_fact_mode"), value: detailAgent.mode }] : []),
            { label: t("extensions.detail_fact_origin"), value: detailAgent.native ? t("extensions.detail_native_agent") : t("extensions.detail_workspace_agent") },
            ...(detailAgent.model
              ? [{ label: t("extensions.detail_fact_model"), value: `${detailAgent.model.providerID}/${detailAgent.model.modelID}` }]
              : []),
          ]}
        />
      ) : null}

      {detailServer ? (() => {
        const status = resolveStatus(detailServer);
        const match = resolveQuickConnectMatch(detailServer.name);
        return (
          <ExtensionDetailModal
            open={true}
            onClose={closeDetail}
            presentation={detailPresentation}
            breadcrumbs={detailBreadcrumbs}
            backLabel={t("extensions.title")}
            name={displayName(detailServer.name)}
            description={match?.description ?? localServerTypeLabel(detailServer)}
            iconSlug={match?.iconSlug}
            iconSrc={match?.iconSrc}
            taxonomy="mcp"
            connected={status === "connected"}
            connectedLabel={friendlyStatus(status)}
            disconnectedLabel={friendlyStatus(status)}
            sourceLabel={localServerSourceLabel(detailServer)}
            errorInfo={readMcpErrorInfo(props.mcpStatuses[detailServer.name])}
            oauth={supportsOauth(detailServer)}
            showEnablementCard={false}
            onChat={chatWith({ connectors: [displayName(detailServer.name)] })}
            configSlot={(
              <McpConfiguredServerDetails
                entry={detailServer}
                status={status}
                errorInfo={null}
                busy={props.busy}
                logoutBusy={logoutBusy}
                logoutTarget={logoutTarget}
                togglingMcp={togglingMcp}
                supportsOauth={supportsOauth}
                onAuthorize={props.authorizeMcp}
                onRequestLogout={requestLogout}
                onRemove={(name) => {
                  setRemoveTarget(name);
                  setRemoveOpen(true);
                }}
                onToggleEnabled={props.setMcpEnabled}
                onToggleBusy={setTogglingMcp}
              />
            )}
          />
        );
      })() : null}

    </>
  );

  const rows: LibraryRow[] = [];

  for (const entry of libraryDirectoryEntries) {
    const configured = isEntryConfigured(entry);
    const enablement = props.enablementContext ? enablementForEntry(entry) : null;
    const hidden = isJidaiExtensionHidden(entry);
    const runtimeStatus = quickConnectStatus(entry)?.status;
    const ready = runtimeStatus ? runtimeStatus === "connected" : configured || enablement?.active;
    rows.push({
      key: getMcpIdentityKey(entry),
      section: "mac",
      taxonomy: taxonomyForDirectoryEntry(entry),
      searchText: `${entry.name} ${entry.description}`,
      node: (
        <ExtensionCard
          name={entry.name}
          description={entry.description}
          iconSlug={entry.iconSlug}
          iconSrc={entry.iconSrc}
          url={typeof entry.url === "string" ? entry.url : undefined}
          taxonomy={taxonomyForDirectoryEntry(entry)}
          connected={Boolean(ready) && !hidden}
          enablement={enablement?.results}
          connecting={props.mcpConnectingName === entry.name}
          hidden={hidden}
          disabled={props.busy}
          nextActionLabel={configured ? undefined : t("connect.row_action_connect")}
          onClick={() => openDetail({ kind: "entry", entry })}
        />
      ),
    });
  }

  for (const server of localServers) {
    const status = resolveStatus(server);
    const group = localServerInventoryGroup(status);
    const match = resolveQuickConnectMatch(server.name);
    const name = displayName(server.name);
    const error = readMcpErrorInfo(props.mcpStatuses[server.name]);
    const attention = libraryRowAttention(group);
    rows.push({
      needsSignIn: group === "needs_signin",
      key: `server:${server.name}`,
      section: "mac",
      taxonomy: "mcp",
      searchText: `${server.name} ${name} ${match?.description ?? ""} ${server.config.type === "remote" ? server.config.url : server.config.command?.join(" ") ?? ""}`,
      node: (
        <ExtensionCard
          name={name}
          description={error ?? match?.description ?? localServerTypeLabel(server)}
          iconSlug={match?.iconSlug}
          iconSrc={match?.iconSrc}
          url={server.config.type === "remote" ? server.config.url : undefined}
          taxonomy="mcp"
          connected={group === "ready"}
          disabled={props.busy}
          statusChip={attention.statusChip}
          nextActionLabel={group === "ready" || group === "disabled" ? undefined : friendlyStatus(status)}
          onClick={() => openDetail({ kind: "server", entry: server })}
        />
      ),
    });
  }

  for (const skill of installedSkills) {
    const hidden = isJidaiExtensionHidden(getSkillHiddenId(skill));
    rows.push({
      key: `skill:${skill.path}`,
      section: "mine",
      taxonomy: "skill",
      searchText: `${skill.name} ${skill.description ?? ""}`,
      node: (
        <ExtensionCard
          name={skill.name}
          description={skill.description ?? t("extensions.row_skill_fallback")}
          taxonomy="skill"
          connected={!hidden}
          hidden={hidden}
          onClick={() => openDetail({ kind: "skill", skill })}
        />
      ),
    });
  }

  const needsSignInCount = rows.filter((row) => row.needsSignIn === true).length;
  const inventory = (
    <LibraryInventory
      rows={rows}
      filter={filter}
      search={search}
      onlyNeedsSignIn={onlyNeedsSignIn}
      emptyState={(
        <LibraryEmptyState
          filter={filter}
          searching={Boolean(search.trim())}
          onAdd={filter === "all" || filter === "skill" ? () => handleAddKind("skill") : undefined}
          onClearSearch={() => setSearch("")}
        />
      )}
    />
  );

  if (screen === "create") {
    return (
      <AddLibraryItemPage
        busy={props.busy}
        onClose={() => setScreen("list")}
        onCreate={handleCreateSkill}
      />
    );
  }

  if (useRoutedDetail && props.detailId) {
    if (activeTarget) {
      return detailPanels;
    }
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 animate-in fade-in duration-300">
        {detailBreadcrumbs ? <LibraryBreadcrumbs items={detailBreadcrumbs} /> : (
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2 w-fit gap-1 px-2 text-muted-foreground"
            onClick={closeDetail}
          >
            <ChevronLeft size={16} />
            {t("extensions.title")}
          </Button>
        )}
        <p className="text-sm text-dls-secondary">{t("extensions.detail_unavailable")}</p>
      </div>
    );
  }

  return (
    <section className="w-full animate-in fade-in duration-300">
      {props.headerActionsTarget ? createPortal(addControl, props.headerActionsTarget) : props.headerActionsTarget === undefined ? (
        <div className="mb-5 flex h-[52px] items-center justify-between border-b border-dls-border px-6">
          <h1 className="text-base leading-6 font-medium">{t("extensions.title")}</h1>
          {addControl}
        </div>
      ) : null}
      <header className="mb-8">
        <h1 className="text-[27px] font-semibold leading-[34px] tracking-[-0.018em]">{t("extensions.title")}</h1>
        <p className="mt-1 max-w-[58ch] text-[15px] leading-[23px] text-muted-foreground">{t("abilities.about")}</p>
      </header>
        <div className="-ml-2.5 mb-6 flex flex-wrap items-center gap-0.5" aria-label={t("extensions.filters_label")}>
          {LIBRARY_FILTERS.map((f) => {
            const selected = filter === f;
            return (
              <button
                key={f}
                type="button"
                aria-pressed={selected}
                onClick={() => setInventoryFilter(f)}
                className={`inline-flex h-8 items-center rounded-[10px] px-2.5 text-[14px] transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                  selected ? "font-semibold text-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {extensionFilterLabel(f)}
              </button>
            );
          })}
          {needsSignInCount > 0 || onlyNeedsSignIn ? (
            <>
              <span className="mx-1 h-4 w-px bg-border" aria-hidden />
              <button
                type="button"
                aria-pressed={onlyNeedsSignIn}
                onClick={toggleNeedsSignIn}
                data-testid="library-needs-sign-in-filter"
                className={`inline-flex h-7 items-center gap-1.5 rounded-[10px] border px-2.5 text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
                  onlyNeedsSignIn
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-background text-muted-foreground hover:border-foreground/40 hover:text-foreground"
                }`}
              >
                <span className="size-1.5 rounded-full bg-amber-9" aria-hidden />
                {t("extensions.filter_needs_sign_in")}
                <span className={onlyNeedsSignIn ? "text-background/70" : "text-dls-secondary"}>{needsSignInCount}</span>
              </button>
            </>
          ) : null}
          <div className="ml-auto flex items-center gap-1">
            <div className="mr-1 w-[min(220px,40vw)]">
              <SettingsListSearchInput
                containerClassName="h-[30px] rounded-lg bg-background hover:bg-background"
                placeholder={t("extensions.search_placeholder")}
                aria-label={t("extensions.search_placeholder")}
                value={search}
                onChange={event => setSearch(event.currentTarget.value)}
              />
            </div>
            {props.onRefresh ? (
              <RefreshButton className="h-[30px] w-8 rounded-lg hover:bg-dls-hover" busy={props.busy} onRefresh={refreshLibrary}>
                {t("common.refresh")}
              </RefreshButton>
            ) : null}
            <LibraryStatusWarning message={props.mcpStatus} />
          </div>
        </div>

      {localServers.length > 0 && props.managedOAuthAvailable === false ? (
        <div
          data-testid="mcp-managed-oauth-unavailable"
          className="mb-4 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-foreground"
        >
          {t("mcp.managed_oauth_unavailable")}
        </div>
      ) : null}

      {props.macApps && (filter === "all" || filter === "connection") && !onlyNeedsSignIn && !search.trim() ? <div className="mb-8">{props.macApps}</div> : null}

      {inventory}

      {filter === "plugin" && props.pluginsContent ? <div className="mt-6">{props.pluginsContent}</div> : null}

        <McpAdvancedConfigSection
          open={showAdvanced}
          configScope={configScope}
          activeConfig={activeConfig}
          canRevealConfig={canRevealConfig}
          revealBusy={revealBusy}
          revealLabel={revealLabel}
          configError={configError}
          onToggle={() => setShowAdvanced((current) => !current)}
          onScopeChange={setConfigScope}
          onReveal={revealConfig}
          onAddMcp={() => handleAddKind("workspace-mcp")}
        />

      <ConfirmModal
        open={logoutOpen}
        title={t("mcp.logout_modal_title")}
        message={t("mcp.logout_modal_message").replace("{server}", displayName(logoutTarget ?? ""))}
        confirmLabel={logoutBusy ? t("mcp.logout_working") : t("mcp.logout_action")}
        cancelLabel={t("common.cancel")}
        variant="danger"
        onCancel={() => {
          if (logoutBusy) return;
          setLogoutOpen(false);
          setLogoutTarget(null);
        }}
        onConfirm={() => {
          void confirmLogout();
        }}
      />

      <ConfirmModal
        open={removeOpen}
        title={t("mcp.remove_modal_title")}
        message={t("mcp.remove_modal_message").replace("{server}", displayName(removeTarget ?? ""))}
        confirmLabel={t("mcp.remove_app")}
        cancelLabel={t("common.cancel")}
        variant="danger"
        onCancel={() => {
          setRemoveOpen(false);
          setRemoveTarget(null);
        }}
        onConfirm={() => {
          if (removeTarget) props.removeMcp(removeTarget);
          setRemoveOpen(false);
          setRemoveTarget(null);
        }}
      />

      <AddMcpModal
        open={addMcpModalOpen}
        onClose={() => setAddMcpModalOpen(false)}
        onAdd={props.connectMcp}
        busy={props.busy}
      />

      {detailPanels}
    </section>
  );
}

export function localServerInventoryGroup(status: ReactMcpStatus): ExtensionInventoryGroup {
  switch (status) {
    case "connected":
      return "ready";
    case "needs_auth":
    case "reconnect_required":
    case "needs_client_registration":
      return "needs_signin";
    case "disabled":
      return "disabled";
    default:
      return "available";
  }
}

export function localServerTypeLabel(entry: McpServerEntry) {
  return entry.config.type === "remote" ? t("mcp.type_cloud") : t("mcp.type_local");
}

export function localServerSourceLabel(entry: McpServerEntry) {
  return entry.source === "config.global" ? t("extensions.local_this_device") : t("extensions.local_this_workspace");
}

export function libraryRowAttention(group: ExtensionInventoryGroup): {
  statusChip?: { label: string; tone: "attention" | "setup" };
  actionLabel?: string;
} {
  if (group === "needs_signin") {
    return { statusChip: { label: t("extensions.row_chip_sign_in"), tone: "attention" }, actionLabel: t("extensions.row_action_sign_in") };
  }
  if (group === "needs_admin_setup" || group === "available") {
    return { statusChip: { label: t("extensions.row_chip_set_up"), tone: "setup" }, actionLabel: t("extensions.row_action_set_up") };
  }
  return {};
}

export function libraryStatusTone(message: string | null): "info" | "warning" {
  return message === t("mcp.reloading_status") || message === t("mcp.connected") ? "info" : "warning";
}

export function LibraryStatusWarning({ message }: { message: string | null }) {
  const descriptionId = useId();
  if (!message?.trim()) return null;
  const tone = libraryStatusTone(message);
  return (
    <Tooltip>
      <TooltipTrigger render={
        <Button
          variant="ghost"
          size="icon-sm"
          className={tone === "warning"
            ? "h-[30px] w-8 rounded-lg bg-amber-3 text-amber-11 hover:bg-amber-4"
            : "h-[30px] w-8 rounded-lg text-dls-secondary hover:bg-dls-hover"}
          aria-label={t("extensions.mcp_status")}
          aria-describedby={descriptionId}
        >
          {tone === "warning" ? <TriangleAlert size={15} /> : <Info size={15} />}
        </Button>
      } />
      <TooltipContent
        id={descriptionId}
        role="tooltip"
        side="bottom"
        align="end"
        className="max-w-[min(432px,calc(100vw-32px))] flex-col items-start gap-2 rounded-[8px] border border-[#e5e5e5] bg-white p-4 text-[#202020] shadow-[0_4px_12px_rgba(0,0,0,0.08),0_16px_32px_rgba(0,0,0,0.08)] [&>[aria-hidden=true]]:border-t [&>[aria-hidden=true]]:border-l [&>[aria-hidden=true]]:border-[#e5e5e5] [&>[aria-hidden=true]]:bg-white [&>[aria-hidden=true]]:fill-white"
      >
        <span className="text-sm leading-5 font-medium">{t("extensions.mcp_status")}</span>
        <span className="whitespace-pre-wrap wrap-break-word text-[13px] leading-5">{message}</span>
      </TooltipContent>
    </Tooltip>
  );
}

export function LibraryEmptyState(props: {
  filter: ExtensionInventoryFilter;
  searching: boolean;
  onAdd?: () => void;
  onClearSearch: () => void;
}) {
  const category = primaryLibraryFilter(props.filter);
  const title = props.searching
    ? t("extensions.empty_filtered_title")
    : t(category === "skill" ? "extensions.empty_skill_title" : category === "plugin" ? "extensions.empty_plugin_title" : "extensions.empty_all_title");
  const description = props.searching
    ? t("extensions.empty_filtered_hint")
    : t(category === "skill" ? "extensions.empty_skill_hint" : category === "plugin" ? "extensions.empty_plugin_hint" : "extensions.empty_all_hint");
  return (
    <div className="flex flex-col items-center gap-3 rounded-[10px] border border-dashed border-dls-border bg-dls-surface px-6 py-12 text-center">
      <h2 className="text-[15px] font-medium text-dls-text">{title}</h2>
      <p className="max-w-md text-[13px] text-dls-secondary">{description}</p>
      {props.searching ? (
        <Button variant="outline" onClick={props.onClearSearch}>{t("extensions.clear_filters")}</Button>
      ) : props.onAdd ? (
        <LibraryAddControl kinds={["skill"]} onSelect={() => props.onAdd?.()} />
      ) : null}
    </div>
  );
}

export type LibraryRow = {
  key: string;
  section: LibrarySection;
  taxonomy: ExtensionTaxonomy;
  searchText: string;
  needsSignIn?: boolean;
  node: ReactNode;
};

const librarySectionOrder: LibrarySection[] = ["mac", "mine"];

function librarySectionLabel(section: LibrarySection) {
  switch (section) {
    case "mac":
      return t("extensions.section_mac");
    case "mine":
      return t("extensions.section_mine");
  }
}

function LibrarySectionHeader(props: { label: string }) {
  return (
    <div className="mb-1 flex items-center justify-between gap-3">
      <h2 className="text-[13px] font-medium text-muted-foreground">
        {props.label}
      </h2>
    </div>
  );
}

export function LibraryInventory(props: {
  rows: LibraryRow[];
  filter: ExtensionInventoryFilter;
  search?: string;
  onlyNeedsSignIn?: boolean;
  emptyState?: ReactNode;
}) {
  const needle = props.search?.trim().toLowerCase() ?? "";
  const category = primaryLibraryFilter(props.filter);
  const visible = props.rows.filter((row) =>
    matchesExtensionFilter(category, row.taxonomy)
    && (!props.onlyNeedsSignIn || row.needsSignIn === true)
    && (!needle || row.searchText.toLowerCase().includes(needle)));
  const sections = librarySectionOrder
    .map((section) => ({ section, rows: visible.filter((row) => row.section === section) }))
    .filter((entry) => entry.rows.length > 0);
  const containerClassName = "flex flex-col";

  return (
    <div className="space-y-8">
      {sections.length === 0 ? props.emptyState ?? null : (
        <div>
          <div className="space-y-8">
            {sections.map(({ section, rows }) => (
              <div key={section} data-library-section={section}>
                <LibrarySectionHeader label={librarySectionLabel(section)} />
                <div className={containerClassName}>
                  {rows.map((row) => (
                    <div key={row.key} data-library-row-key={row.key}>{row.node}</div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function readMcpErrorInfo(status: McpStatusMap[string] | undefined) {
  if (!status || status.status !== "failed") return null;
  return "error" in status ? status.error : t("mcp.connection_failed");
}

type McpConfiguredServerDetailsProps = {
  entry: McpServerEntry;
  status: ReactMcpStatus;
  errorInfo: string | null;
  busy: boolean;
  logoutBusy: boolean;
  logoutTarget: string | null;
  togglingMcp: string | null;
  supportsOauth: (entry: McpServerEntry) => boolean;
  onAuthorize: (entry: McpServerEntry) => void;
  onRequestLogout: (name: string) => void;
  onRemove: (name: string) => void;
  onToggleEnabled?: (name: string, enabled: boolean) => Promise<void> | void;
  onToggleBusy: (value: SetStateAction<string | null>) => void;
};

function McpConfiguredServerDetails(props: McpConfiguredServerDetailsProps) {
  return (
    <div className="space-y-3 rounded-xl border border-dls-border bg-dls-surface px-4 py-3">
      <div className="flex items-center gap-2">
        <span className="rounded-md border border-dls-border bg-dls-surface px-2 py-0.5 text-[10px] font-medium text-dls-text">
          {t("mcp.cap_tools")}
        </span>
        {props.entry.config.type === "remote" ? (
          <span className="rounded-md border border-dls-border bg-dls-surface px-2 py-0.5 text-[10px] font-medium text-dls-text">
            {t("mcp.cap_signin")}
          </span>
        ) : null}
      </div>
      {props.errorInfo ? <div className="rounded-lg border border-red-6 bg-red-2 px-3 py-2 text-xs text-red-11">{props.errorInfo}</div> : null}
      {props.entry.managedOAuth?.status === "reconnect_required" && props.entry.managedOAuth.lastError ? (
        <div
          data-testid="mcp-managed-reconnect-reason"
          className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-foreground"
        >
          {props.entry.managedOAuth.lastError}
        </div>
      ) : null}
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[11px] text-dls-secondary transition-colors hover:text-dls-text">
          <Code2 size={11} />
          {t("mcp.technical_details")}
          <ChevronDown size={10} className="transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-1.5 break-all rounded-lg bg-dls-hover px-3 py-2 font-mono text-[11px] text-dls-secondary">
          {props.entry.config.type === "remote" ? props.entry.config.url : props.entry.config.command?.join(" ")}
        </div>
      </details>
      <McpConfiguredServerAuthActions {...props} />
      <div className="flex justify-end gap-2 pt-1">
        {props.onToggleEnabled && props.entry.source !== "config.global" ? (
          <Button
            variant="outline"
            size="sm"
            disabled={props.busy || props.togglingMcp === props.entry.name}
            onClick={(event) => {
              event.stopPropagation();
              if (props.togglingMcp) return;
              const next = props.entry.config.enabled !== false ? false : true;
              props.onToggleBusy(props.entry.name);
              void Promise.resolve(props.onToggleEnabled?.(props.entry.name, next)).finally(() => props.onToggleBusy(null));
            }}
          >
            <Power size={13} />
            {props.entry.config.enabled === false ? t("mcp.enable_app") : t("mcp.disable_app")}
          </Button>
        ) : null}
        <Button
          variant="destructive"
          size="sm"
          onClick={(event) => {
            event.stopPropagation();
            props.onRemove(props.entry.name);
          }}
        >
          {t("mcp.remove_app")}
        </Button>
      </div>
    </div>
  );
}

function McpConfiguredServerAuthActions(props: McpConfiguredServerDetailsProps) {
  if (!props.supportsOauth(props.entry)) return null;
  if (props.status !== "connected") {
    return (
      <>
        <div className="flex items-center justify-between gap-3 pt-1">
          <div className="text-xs text-dls-secondary">{t("mcp.logout_label")}</div>
          <Button
            data-testid="mcp-managed-auth-action"
            size="sm"
            disabled={props.busy}
            onClick={() => props.onAuthorize(props.entry)}
          >
            {props.status === "reconnect_required" ? t("mcp.action_reconnect") : t("mcp.login_action")}
          </Button>
        </div>
        <div className="text-[11px] text-dls-secondary/70">{t("mcp.login_hint")}</div>
      </>
    );
  }
  return (
    <>
      <div className="flex items-center justify-between gap-3 pt-1">
        <div className="text-xs text-dls-secondary">{t("mcp.logout_label")}</div>
        <Button
          variant="destructive"
          size="sm"
          disabled={props.busy || props.logoutBusy}
          onClick={() => props.onRequestLogout(props.entry.name)}
        >
          {props.logoutBusy && props.logoutTarget === props.entry.name ? t("mcp.logout_working") : t("mcp.logout_action")}
        </Button>
      </div>
      <div className="text-[11px] text-dls-secondary/70">{t("mcp.logout_hint")}</div>
    </>
  );
}

export function McpAdvancedConfigSection(props: {
  open: boolean;
  configScope: ConfigScope;
  activeConfig: EngineConfigFile | null;
  canRevealConfig: boolean;
  revealBusy: boolean;
  revealLabel: string;
  configError: string | null;
  onToggle: () => void;
  onScopeChange: (scope: ConfigScope) => void;
  onReveal: () => Promise<void>;
  onAddMcp?: () => void;
}) {
  return (
    <div className="mt-8 overflow-hidden rounded-[13px]">
      <button type="button" aria-expanded={props.open} className="flex w-full items-center justify-between rounded-[13px] py-3 text-left transition-colors hover:text-foreground" onClick={props.onToggle}>
        <div className="flex items-center gap-3">
          <Settings2 size={16} className="text-dls-secondary" />
          <div className="text-left">
            <div className="text-sm font-medium text-dls-text">{t("mcp.advanced_settings")}</div>
            <div className="text-xs text-dls-secondary">{t("mcp.advanced_settings_hint")}</div>
          </div>
        </div>
        <div className={`transition-transform ${props.open ? "rotate-180" : ""}`}>
          <ChevronDown size={16} className="text-dls-secondary" />
        </div>
      </button>
      {props.open ? (
        <div className="animate-in fade-in space-y-4 py-3 duration-200">
          <div className="flex flex-col gap-2">
            <div className="text-xs text-dls-secondary">{t("mcp.custom_app_cta_hint")}</div>
            <div className="flex flex-wrap items-center gap-2">
              {props.onAddMcp ? (
                <Button variant="outline" onClick={props.onAddMcp}>
                  <Plus size={14} />
                  {t("extensions.add_workspace_mcp")}
                </Button>
              ) : null}
            </div>
          </div>
          <div className="flex flex-col gap-1 text-xs">
            <div className="text-dls-secondary">{t("mcp.config_file")}</div>
            <div className="truncate font-mono text-[11px] text-dls-secondary/80">
              {props.activeConfig?.path ?? t("mcp.config_not_loaded")}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => void props.onReveal()} disabled={!props.canRevealConfig}>
                {props.revealBusy ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    {t("mcp.opening_label")}
                  </>
                ) : (
                  <>
                    <FolderOpen size={14} />
                    {props.revealLabel}
                  </>
                )}
              </Button>
            </div>
            {props.activeConfig && props.activeConfig.exists === false ? <div className="text-[11px] text-dls-secondary">{t("mcp.file_not_found")}</div> : null}
          </div>
          {props.configError ? <div className="text-xs text-red-11">{props.configError}</div> : null}
        </div>
      ) : null}
    </div>
  );
}

export default McpView;
