import { disconnectError, ProviderAccessError, refreshDeviceAccounts } from "@/react-app/infra/provider-accounts";
import { useSyncExternalStore } from "react";
import { integrationMethods, legacyProviderMethods, type ProviderAnswers, type ProviderField } from "./provider-methods";
import { featureAnalytics } from "@/app/lib/analytics";
import { providerCredentialScope, useProviderCredentialHealth } from "./credential-health";
import { createClientV2, isEngineV2Client } from "@/app/lib/engine-v2-adapter";
import { CLAUDE_AGENT_HOST_PROVIDER_ID, CLAUDE_AGENT_PROVIDER_ID, CLAUDE_CODE_CHECK_TIMEOUT_MESSAGE, CLAUDE_CODE_CHECK_TIMEOUT_MS, CLAUDE_CODE_NAME, CLAUDE_CODE_SIGN_IN_POLL_MS, claudeCodeMissing, plainClaudeMessage, type ClaudeAgentSetupState, type ClaudeAgentIntegration } from "@/app/lib/claude-agent";
import type { JidaiServerClient } from "@/app/lib/jidai-server";
import { fetchProviderCatalog, providerListQueryKey, refreshProviderListQueries } from "../../../infra/provider-list-query";

import { applyEdits, modify, parse } from "jsonc-parser";
import type {
  ProviderAuthAuthorization,
  ProviderListResponse,
} from "@opencode-ai/sdk/v2/client";

import { t } from "../../../../i18n";
import { unwrap, waitForHealthy } from "../../../../app/lib/engine-client";
import {
  readEngineConfig,
  writeEngineConfig,
  engineRestart,
} from "../../../../app/lib/desktop";
import { buildJidaiWorkspaceBaseUrl, JidaiServerError } from "../../../../app/lib/jidai-server";
import type {
  Client,
  ProviderListItem,
  WorkspaceDisplay,
} from "../../../../app/types";
import { isDesktopRuntime, safeStringify } from "../../../../app/utils";
import {
  compareProviders,
  filterProviderList,
} from "../../../../app/utils/providers";
import { getReactQueryClient } from "../../../infra/query-client";
import {
  ensureProviderCatalogQuery,
  ensureProviderListQuery,
} from "../../../infra/provider-list-query";
import type { JidaiServerStoreSnapshot } from "../jidai-server-store";

export type ProviderAuthJidaiServer = {
  getSnapshot: () => Pick<
    JidaiServerStoreSnapshot,
    "jidaiServerStatus" | "jidaiServerClient"
  > & {
    jidaiServerHostInfo?: { generation: number | null } | null;
    jidaiServerCapabilities: { config?: { read?: boolean; write?: boolean }; } | null;
  };
};
import { dispatchNewProviders, dispatchProviderCatalogChanged } from "../../../../app/lib/provider-events";
import { readManagedDisabledProviders, updateManagedDisabledProviders } from "../managed-engine-config";

type ProviderReturnFocusTarget = "none" | "composer";

let lastGlobalProviderDisposeRefreshAt = 0;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stableConfigValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stableConfigValue);
  }
  if (!isRecord(value)) {
    return value;
  }
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, stableConfigValue(value[key])]),
  );
}

function canonicalConfig(raw: string): string | null {
  const parsed: unknown = parse(raw);
  if (parsed === undefined && raw.trim()) return null;
  return JSON.stringify(stableConfigValue(parsed ?? {}));
}

function configsAreSemanticallyEqual(left: string, right: string): boolean {
  if (left === right) return true;
  const leftCanonical = canonicalConfig(left);
  const rightCanonical = canonicalConfig(right);
  return leftCanonical !== null && leftCanonical === rightCanonical;
}

export type ProviderAuthMethod = {
  type: "oauth" | "api" | "cloud" | "external";
  label: string;
  methodIndex?: number;
  methodID?: string;
  form?: ProviderField[];
};

export type ProviderAuthProvider = {
  id: string;
  name: string;
  env: string[];
};

export type ProviderOAuthStartResult = {
  methodIndex: number;
  authorization: ProviderAuthAuthorization;
  attemptID?: string;
  paste?: boolean;
  cancel?: () => void;
};

export type ProviderLoadState = {
  status: "idle" | "loading" | "ready" | "error";
  error: string | null;
};

export type ProviderAuthStoreSnapshot = {
  claudeAgent?: ClaudeAgentSetupState;
  providerLoadState: ProviderLoadState;
  providerAuthModalOpen: boolean;
  providerAuthBusy: boolean;
  providerAuthError: string | null;
  providerAuthMethods: Record<string, ProviderAuthMethod[]>;
  providerAuthPreferredProviderId: string | null;
  providerAuthProviders: ProviderAuthProvider[];
};

type CreateProviderAuthStoreOptions = {
  claudeCheckTiming?: { pollMs?: number; settleMs?: number; timeoutMs?: number; followUpMs?: number; signInPollMs?: number };
  claudeSignInAvailable?: () => boolean;
  nativeJidaiClient?: () => JidaiServerClient | null;
  nativeWorkspaceId?: () => string | null;
  client: () => Client | null;
  providers: () => ProviderListItem[];
  providerDefaults: () => Record<string, string>;
  providerConnectedIds: () => string[];
  disabledProviders: () => string[];
  selectedWorkspaceDisplay: () => WorkspaceDisplay;
  providerBaseUrl: () => string;
  selectedWorkspaceRoot: () => string;
  runtimeWorkspaceId: () => string | null;
  ensureRuntimeWorkspaceId?: () => Promise<string | null | undefined>;
  jidaiServer: ProviderAuthJidaiServer;
  setProviders: (value: ProviderListItem[]) => void;
  setProviderDefaults: (value: Record<string, string>) => void;
  setProviderConnectedIds: (value: string[]) => void;
  setDisabledProviders: (value: string[]) => void;
  markEngineConfigReloadRequired: () => void;
  focusPromptSoon?: () => void;
};

type MutableState = {
  providerLoadState: ProviderLoadState;
  providerAuthModalOpen: boolean;
  providerAuthBusy: boolean;
  providerAuthError: string | null;
  providerAuthMethods: Record<string, ProviderAuthMethod[]>;
  providerAuthPreferredProviderId: string | null;
  providerAuthReturnFocusTarget: ProviderReturnFocusTarget;
};

export type ProviderAuthStore = ReturnType<typeof createProviderAuthStore>;

export function createProviderAuthStore(options: CreateProviderAuthStoreOptions) {
  const listeners = new Set<() => void>();
  const reportedOAuthConnections = new Set<string>();
  const reportOAuthConnected = (providerId: string) => {
    if (reportedOAuthConnections.has(providerId)) return;
    reportedOAuthConnections.add(providerId);
    featureAnalytics.providerConnected(providerId, "oauth");
  };

  let snapshot: ProviderAuthStoreSnapshot;
  let disposed = false;
  let started = false;
  let claudeIntegration: ClaudeAgentIntegration | null = null;
  let claudeBusy = false;
  let claudeChecking = false;
  let claudeVerified = false;
  let claudeError: string | null = null;
  let claudeContext = "";
  let claudeFollowUp: ReturnType<typeof setTimeout> | null = null;
  let claudeIdleWaiters: Array<() => void> = [];
  let claudeSignIn: "idle" | "checking" | "browser" = "idle";
  let claudeSignInRun = 0;
  let claudeInstalled: boolean | null = null;
  let claudeInstalledContext = "";
  const nativeTarget = () => ({
    client: options.nativeJidaiClient ? options.nativeJidaiClient() : options.jidaiServer.getSnapshot().jidaiServerClient,
    workspaceId: (options.nativeWorkspaceId ? options.nativeWorkspaceId() : options.runtimeWorkspaceId())?.trim() || null,
  });
  const requireProviderIntegration = (client: ReturnType<typeof createClientV2>) => {
    const target = client.forProviderWorkspace(nativeTarget().workspaceId);
    if (!target) throw new Error("Choose a workspace to connect or disconnect a provider.");
    return target.integration;
  };
  const nativeContext = () => {
    const target = nativeTarget();
    return JSON.stringify([target.client?.baseUrl, target.client?.token, target.workspaceId]);
  };
  const claudeAvailable = () => {
    const target = nativeTarget();
    return Boolean(target.workspaceId && target.client);
  };
  const claudeLoginOffered = () => claudeAvailable() && claudeContext === nativeContext()
    && Boolean(claudeIntegration?.methods.some((method) => method.id === "claude-login" && method.type === "external"));
  const claudeCanSignIn = () => options.claudeSignInAvailable
    ? options.claudeSignInAvailable()
    : isDesktopRuntime() && options.selectedWorkspaceDisplay().workspaceType === "local" && Boolean(nativeTarget().client?.canSignInToClaudeCode);
  const claudeSetupState = (): ClaudeAgentSetupState | undefined => {
    if (!claudeAvailable()) return undefined;
    const current = claudeContext === nativeContext();
    return {
      integration: current ? claudeIntegration : null,
      busy: claudeBusy || claudeSignIn !== "idle",
      checking: claudeChecking || claudeSignIn === "checking",
      verified: current && claudeVerified,
      error: current ? claudeError : null,
      canSignIn: claudeCanSignIn(),
      signingIn: current && claudeSignIn === "browser",
      ...(claudeInstalled !== null && claudeInstalledContext === nativeContext() ? { installed: claudeInstalled } : {}),
    };
  };

  let state: MutableState = {
    providerLoadState: { status: "idle", error: null },
    providerAuthModalOpen: false,
    providerAuthBusy: false,
    providerAuthError: null,
    providerAuthMethods: {},
    providerAuthPreferredProviderId: null,
    providerAuthReturnFocusTarget: "none",
  };

  const emitChange = () => {
    for (const listener of listeners) listener();
   };

  let providerCatalog: ProviderListItem[] = [];

  const getProviderAuthProviders = (): ProviderAuthProvider[] => {
    const merged = new Map<string, ProviderAuthProvider>();

    for (const provider of [...options.providers(), ...providerCatalog]) {
      const id = provider.id?.trim();
      if (!id || merged.has(id)) continue;
      merged.set(id, {
        id,
        name: provider.name?.trim() || id,
        env: Array.isArray(provider.env) ? provider.env : [],
      });
    }

    if (claudeLoginOffered() && !merged.has(CLAUDE_AGENT_HOST_PROVIDER_ID)) {
      merged.set(CLAUDE_AGENT_HOST_PROVIDER_ID, { id: CLAUDE_AGENT_HOST_PROVIDER_ID, name: "Anthropic", env: [] });
    }
    return Array.from(merged.values()).toSorted(compareProviders);
  };

  const resolveJidaiConfigTarget = async (mode: "read" | "write") => {
    const jidaiSnapshot = options.jidaiServer.getSnapshot();
    const jidaiClient = jidaiSnapshot.jidaiServerClient;
    let jidaiWorkspaceId = options.runtimeWorkspaceId()?.trim() || null;
    if (!jidaiWorkspaceId && jidaiSnapshot.jidaiServerStatus === "connected" && jidaiClient) {
      jidaiWorkspaceId = (await options.ensureRuntimeWorkspaceId?.())?.trim() || null;
    }
    const hasJidaiTarget =
      jidaiSnapshot.jidaiServerStatus === "connected" &&
      Boolean(jidaiClient && jidaiWorkspaceId);
    const canUseJidaiServer =
      hasJidaiTarget &&
      jidaiSnapshot.jidaiServerCapabilities?.config?.[mode] !== false;
    return {
      jidaiClient,
      jidaiWorkspaceId,
      hasJidaiTarget,
      canUseJidaiServer,
    };
  };

  const refreshSnapshot = () => {
    snapshot = {
      claudeAgent: claudeSetupState(),
      providerLoadState: state.providerLoadState,
      providerAuthModalOpen: state.providerAuthModalOpen,
      providerAuthBusy: state.providerAuthBusy,
      providerAuthError: state.providerAuthError,
      providerAuthMethods: state.providerAuthMethods,
      providerAuthPreferredProviderId: state.providerAuthPreferredProviderId,
      providerAuthProviders: getProviderAuthProviders(),
    };
  };

  const mutateState = (updater: (current: MutableState) => MutableState) => {
    state = updater(state);
    refreshSnapshot();
    emitChange();
  };

  const setStateField = <K extends keyof MutableState>(
    key: K,
    value: MutableState[K],
  ) => {
    if (Object.is(state[key], value)) return;
    mutateState((current) => ({ ...current, [key]: value }));
  };

  const readProjectConfigFile = async () => {
    const root = options.selectedWorkspaceRoot().trim();
    const isLocalWorkspace =
      options.selectedWorkspaceDisplay().workspaceType === "local";
    const { jidaiClient, jidaiWorkspaceId, hasJidaiTarget, canUseJidaiServer } =
      await resolveJidaiConfigTarget("read");

    if (canUseJidaiServer && jidaiClient && jidaiWorkspaceId) {
      return await jidaiClient.readEngineConfigFile(jidaiWorkspaceId, "project");
    }

    if (hasJidaiTarget) {
      throw new Error("Jidai server config API is unavailable for this workspace.");
    }

    if (isLocalWorkspace && isDesktopRuntime() && root) {
      return await readEngineConfig("project", root);
    }

    return null;
  };

  const writeProjectConfigFile = async (content: string, isCurrent = () => true) => {
    const root = options.selectedWorkspaceRoot().trim();
    const isLocalWorkspace =
      options.selectedWorkspaceDisplay().workspaceType === "local";
    const { jidaiClient, jidaiWorkspaceId, hasJidaiTarget, canUseJidaiServer } =
      await resolveJidaiConfigTarget("write");
    if (!isCurrent()) return false;

    if (canUseJidaiServer && jidaiClient && jidaiWorkspaceId) {
      const result = await jidaiClient.writeEngineConfigFile(
        jidaiWorkspaceId,
        "project",
        content,
      ) as { ok: boolean; stderr?: string; stdout?: string };
      if (!result.ok) {
        throw new Error(result.stderr || result.stdout || "Failed to write jidai-code.jsonc");
      }
      return true;
    }

    if (hasJidaiTarget) {
      throw new Error("Jidai server config API is unavailable for this workspace.");
    }

    if (isLocalWorkspace && isDesktopRuntime() && root) {
      const result = await writeEngineConfig("project", root, content) as { ok: boolean; stderr?: string; stdout?: string };
      if (!result.ok) {
        throw new Error(result.stderr || result.stdout || "Failed to write jidai-code.jsonc");
      }
      return true;
    }

    return false;
  };

  const updateProjectConfigFile = async (
    updater: (raw: string) => string,
    fallbackUpdate?: (config: Record<string, unknown>) => Record<string, unknown>,
    isCurrent = () => true,
  ) => {
    const configFile = await readProjectConfigFile() as { content?: string } | null;
    if (!isCurrent()) return false;
    if (configFile) {
      const raw = configFile.content?.trim()
        ? configFile.content
        : "{}\n";
      const next = updater(raw);
      if (configsAreSemanticallyEqual(raw, next)) {
        return false;
      }
      return await writeProjectConfigFile(next);
    }

    if (!fallbackUpdate) {
      return false;
    }

    const c = options.client();
    const jidaiSnapshot = options.jidaiServer.getSnapshot();
    const workspaceId = options.runtimeWorkspaceId();
    const workspaceType = options.selectedWorkspaceDisplay().workspaceType;
    const canUseManagedRuntime = Boolean(jidaiSnapshot.jidaiServerClient && workspaceId?.trim() && workspaceType === "local");
    if (!c && !canUseManagedRuntime) {
      throw new Error(t("providers.not_connected"));
    }
    const config = c ? unwrap(await c.config.get()) : {};
    const next = fallbackUpdate(config);
    await updateManagedDisabledProviders({
      engineApi: c,
      jidaiClient: jidaiSnapshot.jidaiServerClient,
      workspaceId,
      workspaceType,
      disabledProviders: next.disabled_providers,
      currentConfig: config,
      removeFallbackKeyWhenEmpty: true,
    });
    return true;
  };

  const normalizeDisabledProviders = (value: unknown) =>
    Array.isArray(value)
      ? [
          ...new Set(
            value
              .filter((entry): entry is string => typeof entry === "string")
              .map((entry) => entry.trim())
              .filter(Boolean),
          ),
        ]
      : [];

  const formatConfigWithProviderDisabledState = (
    raw: string,
    providerId: string,
    disabled: boolean,
  ) => {
    const resolvedProviderId = providerId.trim();
    let updated = raw.trim()
      ? raw
      : "{}\n";
    const parsed = parse(updated) as Record<string, unknown> | undefined;
    const currentDisabled = normalizeDisabledProviders(parsed?.disabled_providers);
    const nextDisabled = disabled
      ? [...currentDisabled.filter((entry) => entry !== resolvedProviderId), resolvedProviderId]
      : currentDisabled.filter((entry) => entry !== resolvedProviderId);

    const disabledEdits = modify(
      updated,
      ["disabled_providers"],
      nextDisabled.length ? nextDisabled : undefined,
      { formattingOptions: { insertSpaces: true, tabSize: 2 } },
    );
    updated = applyEdits(updated, disabledEdits);
    return updated.endsWith("\n") ? updated : `${updated}\n`;
  };

  const ensureProjectProviderDisabledState = async (
    providerId: string,
    disabled: boolean,
  ) => {
    const resolvedProviderId = providerId.trim();
    if (!resolvedProviderId) {
      throw new Error(t("providers.provider_id_required"));
    }

    const nextFrom = (currentDisabled: string[]) => currentDisabled.includes(resolvedProviderId) === disabled
      ? currentDisabled
      : disabled
        ? [...currentDisabled, resolvedProviderId]
        : currentDisabled.filter((entry) => entry !== resolvedProviderId);
    const unchanged = (currentDisabled: string[], nextDisabled: string[]) =>
      nextDisabled.length === currentDisabled.length &&
      nextDisabled.every((entry, index) => entry === currentDisabled[index]);

    const c = options.client();
    const jidaiSnapshot = options.jidaiServer.getSnapshot();
    const workspaceId = options.runtimeWorkspaceId();
    const workspaceType = options.selectedWorkspaceDisplay().workspaceType;
    if (!workspaceId?.trim() && !options.selectedWorkspaceRoot().trim()) {
      return false;
    }
    const canUseManagedRuntime = Boolean(
      jidaiSnapshot.jidaiServerClient && workspaceId?.trim() && workspaceType === "local",
    );

    if (canUseManagedRuntime || c) {
      const currentDisabled = normalizeDisabledProviders(await readManagedDisabledProviders({
        engineApi: c,
        jidaiClient: jidaiSnapshot.jidaiServerClient,
        workspaceId,
        workspaceType,
      }).catch(() => options.disabledProviders()));
      const nextDisabled = nextFrom(currentDisabled);
      if (unchanged(currentDisabled, nextDisabled)) {
        if (!unchanged(normalizeDisabledProviders(options.disabledProviders()), currentDisabled)) {
          options.setDisabledProviders(currentDisabled);
        }
        return false;
      }
      const result = await updateManagedDisabledProviders({
        engineApi: c,
        jidaiClient: jidaiSnapshot.jidaiServerClient,
        workspaceId,
        workspaceType,
        disabledProviders: nextDisabled,
        removeFallbackKeyWhenEmpty: true,
        markReloadRequired: () => options.markEngineConfigReloadRequired(),
      });
      options.setDisabledProviders(result.disabledProviders);
      options.markEngineConfigReloadRequired();
      refreshSnapshot();
      emitChange();
      return true;
    }

    const currentDisabled = normalizeDisabledProviders(options.disabledProviders());
    const nextDisabled = nextFrom(currentDisabled);
    if (unchanged(currentDisabled, nextDisabled)) return false;

    const updatedConfig = await updateProjectConfigFile(
      (raw) => formatConfigWithProviderDisabledState(raw, resolvedProviderId, disabled),
      (config) => {
        const nextConfig = { ...config };
        if (nextDisabled.length) {
          nextConfig.disabled_providers = nextDisabled;
        } else {
          delete nextConfig.disabled_providers;
        }
        return nextConfig;
      },
    );

    if (!updatedConfig) {
      throw new Error("Could not update disabled providers for this workspace.");
    }

    options.setDisabledProviders(nextDisabled);
    options.markEngineConfigReloadRequired();
    refreshSnapshot();
    emitChange();
    return true;
  };

  let providerListInitialized = false;

  const applyProviderListState = (value: ProviderListResponse, opts?: { suppressNewProviderEvent?: boolean }) => {
    const prevConnected = new Set(options.providerConnectedIds());
    const nextConnected = value.connected ?? [];
    const nextAll = value.all ?? [];
    options.setProviders(nextAll);
    options.setProviderDefaults(value.default ?? {});
    options.setProviderConnectedIds(nextConnected);
    refreshSnapshot();
    emitChange();

    if (!providerListInitialized) {
      providerListInitialized = true;
      return;
    }

    if (!opts?.suppressNewProviderEvent) {
      const newIds = nextConnected.filter((id) => !prevConnected.has(id));
      if (newIds.length > 0) {
        const infos = newIds.map((id) => {
          const provider = nextAll.find((p) => (p.id ?? "") === id);
          const models = provider?.models ?? {};
          const firstModelId = Object.keys(models)[0];
          return {
            id,
            name: provider?.name ?? id,
            providerId: id,
            firstModelId,
            firstModelName: firstModelId
              ? (models[firstModelId]?.name ?? firstModelId)
              : undefined,
          };
        });
        dispatchNewProviders({ providers: infos, source: "local_config" });
      }
    }
  };

  const removeProviderFromState = (providerId: string) => {
    const resolved = providerId.trim();
    if (!resolved) return;
    options.setProviders(options.providers().filter((provider) => provider.id !== resolved));
    options.setProviderConnectedIds(
      options.providerConnectedIds().filter((id) => id !== resolved),
    );
    options.setProviderDefaults(
      Object.fromEntries(
        Object.entries(options.providerDefaults()).filter(([id]) => id !== resolved),
      ),
    );
    refreshSnapshot();
    emitChange();
  };

  const assertNoClientError = (result: unknown) => {
    const maybe = result as { error?: unknown } | null | undefined;
    if (!maybe || maybe.error === undefined) return;
    throw new Error(describeProviderError(maybe.error, t("providers.request_failed")));
  };

  const removeProviderAuthCredentials = async (providerId: string, credentialID?: string) => {
    const workspaceId = options.runtimeWorkspaceId();
    if (workspaceId && options.providerBaseUrl().trim()) useProviderCredentialHealth.getState().bindWorkspace(workspaceId, providerCredentialScope(options.providerBaseUrl()));
    const changed = () => { if (workspaceId) useProviderCredentialHealth.getState().changed(workspaceId, providerId); };
    const c = options.client();
    if (!c) {
      throw new Error(t("providers.not_connected"));
    }

    if (isEngineV2Client(c)) {
      const integration = requireProviderIntegration(c);
      const result = credentialID
        ? await integration.removeAccount({ integrationID: providerId, credentialID })
        : await integration.disconnect({ integrationID: providerId });
      if (result.error !== undefined) {
        await refreshDeviceAccounts();
        throw new ProviderAccessError(disconnectError(result.response.status));
      }
      changed();
      await refreshDeviceAccounts();
      return;
    }

    if (credentialID) throw new ProviderAccessError(disconnectError(409));
    const authClient = c.auth as unknown as {
      remove?: (options: { providerID: string }) => Promise<unknown>;
      set?: (options: { providerID: string; auth: unknown }) => Promise<unknown>;
    };
    if (typeof authClient.remove === "function") {
      const result = await authClient.remove({ providerID: providerId });
      assertNoClientError(result);
      changed();
      return;
    }

    const rawClient = (c as unknown as {
      client?: { delete?: (options: { url: string }) => Promise<unknown> };
    }).client;
    if (rawClient?.delete) {
      assertNoClientError(await rawClient.delete({ url: `/auth/${encodeURIComponent(providerId)}` }));
      changed();
      return;
    }

    if (typeof authClient.set === "function") {
      const result = await authClient.set({ providerID: providerId, auth: null });
      assertNoClientError(result);
      changed();
      return;
    }

    throw new Error(t("providers.removal_unsupported"));
  };

  const describeProviderError = (error: unknown, fallback: string) => {
    const readString = (value: unknown, max = 700) => {
      if (typeof value !== "string") return null;
      const trimmed = value.trim();
      if (!trimmed) return null;
      if (trimmed.length <= max) return trimmed;
      return `${trimmed.slice(0, Math.max(0, max - 3))}...`;
    };

    const records: Record<string, unknown>[] = [];
    const root = error && typeof error === "object" ? (error as Record<string, unknown>) : null;
    if (root) {
      records.push(root);
      if (root.data && typeof root.data === "object") {
        records.push(root.data as Record<string, unknown>);
      }
      if (root.cause && typeof root.cause === "object") {
        const cause = root.cause as Record<string, unknown>;
        records.push(cause);
        if (cause.data && typeof cause.data === "object") {
          records.push(cause.data as Record<string, unknown>);
        }
      }
    }

    const firstString = (keys: string[]) => {
      for (const record of records) {
        for (const key of keys) {
          const value = readString(record[key]);
          if (value) return value;
        }
      }
      return null;
    };

    const firstNumber = (keys: string[]) => {
      for (const record of records) {
        for (const key of keys) {
          const value = record[key];
          if (typeof value === "number" && Number.isFinite(value)) return value;
        }
      }
      return null;
    };

    const status = firstNumber(["statusCode", "status"]);
    const provider = firstString(["providerID", "providerId", "provider"]);
    const code = firstString(["code", "errorCode"]);
    const response = firstString(["responseBody", "body", "response"]);
    const raw =
      (error instanceof Error ? readString(error.message) : null) ||
      firstString(["message", "detail", "reason", "error"]) ||
      (typeof error === "string" ? readString(error) : null);

    const generic = raw && /^unknown\s+error$/i.test(raw);
    const heading = (() => {
      if (status === 401 || status === 403) return t("providers.auth_failed");
      if (status === 429) return t("providers.rate_limit_exceeded");
      if (provider) return t("providers.provider_error", { provider });
      return fallback;
    })();

    const lines = [heading];
    if (raw && !generic && raw !== heading) lines.push(raw);
    if (status && !heading.includes(String(status))) lines.push(`Status: ${status}`);
    if (provider && !heading.includes(provider)) lines.push(`Provider: ${provider}`);
    if (code) lines.push(`Code: ${code}`);
    if (response) lines.push(`Response: ${response}`);
    if (lines.length > 1) return lines.join("\n");

    if (raw && !generic) return raw;
    if (error && typeof error === "object") {
      const serialized = safeStringify(error);
      if (serialized && serialized !== "{}") return serialized;
    }
    return fallback;
  };

  const buildProviderAuthMethods = (
    methods: Record<string, ProviderAuthMethod[]>,
    availableProviders: ProviderAuthProvider[],
    native = false,
  ) => {
    const merged = Object.fromEntries(
      Object.entries(methods ?? {}).map(([id, providerMethods]) => [
        id,
        (providerMethods ?? []).map((method, methodIndex) => ({
          ...method,
          methodIndex,
        })),
      ]),
    ) as Record<string, ProviderAuthMethod[]>;

    for (const provider of availableProviders ?? []) {
      const id = provider.id?.trim();
      if (!id) continue;
      if (native || !Array.isArray(provider.env) || provider.env.length === 0) continue;
      const existing = merged[id] ?? [];
      if (existing.some((method) => method.type === "api")) continue;
      merged[id] = [...existing, { type: "api", label: t("providers.api_key_label") }];
    }

    const availableProvidersById = new Map((availableProviders ?? []).map((provider) => [provider.id, provider]));
    for (const [id, providerMethods] of Object.entries(merged)) {
      const provider = availableProvidersById.get(id);
      const normalizedId = id.trim().toLowerCase();
      const normalizedName = provider?.name?.trim().toLowerCase() ?? "";
      const isOpenAiProvider = normalizedId === "openai" || normalizedName === "openai";
      if (!isOpenAiProvider) continue;
      merged[id] = providerMethods.filter((method) => {
        if (method.type !== "oauth") return true;
        if (native) return true;
        if (!isDesktopRuntime()) return false;
        const label = method.label.toLowerCase();
        return !/headless|device/.test(label);
      });
    }

    return merged;
  };

  const loadProviderCatalog = async (client: Client, baseUrl = options.providerBaseUrl()) => {
    try {
      const catalog = filterProviderList(
        await ensureProviderCatalogQuery(getReactQueryClient(), {
          client,
          baseUrl,
          directory: options.selectedWorkspaceRoot(),
        }),
        options.disabledProviders(),
      );
      providerCatalog = catalog.all ?? [];
    } catch {
      providerCatalog = [];
    }
  };

  const claudeCatalogTarget = (target: { client: JidaiServerClient; workspaceId: string }) => {
    const baseUrl = `${buildJidaiWorkspaceBaseUrl(target.client.baseUrl, target.workspaceId)}/engine2`;
    const directory = options.selectedWorkspaceRoot();
    return { baseUrl, directory, client: createClientV2(baseUrl, directory, { token: target.client.token }) };
  };

  const readClaudeModels = async (target: { client: JidaiServerClient; workspaceId: string }) => {
    const { client, directory } = claudeCatalogTarget(target);
    const list = await fetchProviderCatalog({ client, directory });
    return { list, listed: list.all.some((provider) => provider.id === CLAUDE_AGENT_PROVIDER_ID && Object.keys(provider.models ?? {}).length > 0) };
  };

  const publishClaudeCatalog = async (target: { client: JidaiServerClient; workspaceId: string }, context: string, known?: ProviderListResponse) => {
    const { baseUrl, directory } = claudeCatalogTarget(target);
    try {
      const list = known ?? (await readClaudeModels(target)).list;
      if (disposed || nativeContext() !== context || !claudeAvailable()) return;
      getReactQueryClient().setQueryData(providerListQueryKey({ baseUrl, directory }), list);
      await refreshProviderListQueries(getReactQueryClient());
      if (disposed || nativeContext() !== context || !claudeAvailable()) return;
      dispatchProviderCatalogChanged({ baseUrl, directory });
    } catch {
    }
  };

  const claudeWait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  const waitForClaudeCheck = async (
    target: { client: JidaiServerClient; workspaceId: string },
    input: { repeat: boolean; current: () => boolean },
  ): Promise<{ integration: ClaudeAgentIntegration; list?: ProviderListResponse; problem: string | null } | null> => {
    const pollMs = options.claudeCheckTiming?.pollMs ?? 600;
    const settleMs = input.repeat ? options.claudeCheckTiming?.settleMs ?? 5_000 : 0;
    const timeoutMs = options.claudeCheckTiming?.timeoutMs ?? CLAUDE_CODE_CHECK_TIMEOUT_MS;
    const started = Date.now();
    let cleanReads = 0;
    for (;;) {
      const integration = await target.client.claudeAgentIntegration(target.workspaceId);
      if (!input.current()) return null;
      const active = integration.connections[0];
      if (!active) throw new Error("Claude Code connection was not returned by the server. Check again before retrying.");
      if (active.status?.status === "needs_auth") return { integration, problem: active.status.message };
      const models = await readClaudeModels(target).catch(() => null);
      if (!input.current()) return null;
      const elapsed = Date.now() - started;
      cleanReads = models?.listed && elapsed >= settleMs ? cleanReads + 1 : 0;
      if (cleanReads >= 2) return { integration, list: models?.list, problem: null };
      if (elapsed >= timeoutMs) throw new Error(CLAUDE_CODE_CHECK_TIMEOUT_MESSAGE);
      await claudeWait(pollMs);
      if (!input.current()) return null;
    }
  };

  async function runClaudeAction(action: "read" | "connect" | "disconnect") {
    if (claudeBusy) return;
    if (!claudeAvailable()) throw new Error("Claude Code sign-in is not available in this workspace.");
    const { client, workspaceId } = nativeTarget();
    if (!client || !workspaceId) throw new Error("Choose a workspace to connect Claude Code.");
    const target = { client, workspaceId };
    const context = nativeContext();
    if (claudeContext !== context) { claudeIntegration = null; claudeVerified = false; }
    claudeContext = context;
    claudeBusy = true;
    claudeChecking = action === "connect";
    claudeError = null;
    if (claudeFollowUp) { clearTimeout(claudeFollowUp); claudeFollowUp = null; }
    refreshSnapshot(); emitChange();
    const current = () => !disposed && context === nativeContext() && claudeAvailable();
    try {
      let integration = await client.claudeAgentIntegration(workspaceId);
      if (!current()) return;
      let list: ProviderListResponse | undefined;
      if (action === "connect") {
        if (!integration.methods.some((method) => method.id === "claude-login" && method.type === "external")) {
          throw new Error("Claude Code setup is unavailable on this server. Update Jidai and check again.");
        }
        const previousIds = new Set(integration.connections.map((connection) => connection.id));
        const repeat = (await readClaudeModels(target).catch(() => null))?.listed === true;
        if (!current()) return;
        claudeVerified = false;
        await client.connectClaudeAgent(workspaceId);
        if (!current()) return;
        integration = await client.claudeAgentIntegration(workspaceId);
        if (!current()) return;
        if (!integration.connections.length) throw new Error("Claude Code connection was not returned by the server. Check again before retrying.");
        const created = integration.connections.filter((connection) => !previousIds.has(connection.id));
        const keep = integration.connections[0] ?? created[0];
        if (keep) {
          for (const connection of integration.connections) {
            if (!previousIds.has(connection.id) || connection.id === keep.id) continue;
            if (!current()) return;
            const latest = await client.claudeAgentIntegration(workspaceId);
            if (!current()) return;
            if (latest.connections[0]?.id === connection.id || !latest.connections.some((entry) => entry.id === connection.id)) continue;
            await client.removeClaudeAgentConnection(workspaceId, connection.id);
          }
          if (!current()) return;
        }
        const checked = await waitForClaudeCheck(target, { repeat, current });
        if (!checked || !current()) return;
        claudeIntegration = checked.integration;
        if (checked.problem) throw new Error(plainClaudeMessage(checked.problem));
        integration = checked.integration;
        list = checked.list;
        claudeVerified = true;
      } else if (action === "disconnect") {
        for (const connection of integration.connections) {
          if (!current()) return;
          await client.removeClaudeAgentConnection(workspaceId, connection.id);
        }
        if (!current()) return;
        integration = await client.claudeAgentIntegration(workspaceId);
        if (!current()) return;
        if (integration.connections.length) throw new Error("Some Claude Code connections remain. Disconnect again to remove them.");
        claudeVerified = false;
      } else if (integration.connections[0]?.status?.status === "needs_auth" || !integration.connections.length) {
        claudeVerified = false;
      }
      if (!current()) return;
      claudeIntegration = integration;
      if (action !== "read") void publishClaudeCatalog(target, context, list);
      if (action === "connect") {
        claudeFollowUp = setTimeout(() => { claudeFollowUp = null; void runClaudeAction("read").catch(() => undefined); }, options.claudeCheckTiming?.followUpMs ?? 15_000);
      }
      return action === "disconnect" ? `Disconnected ${CLAUDE_CODE_NAME} from Jidai. Claude Code itself stays signed in.` : `${CLAUDE_CODE_NAME} connected`;
    } catch (error) {
      if (!current()) return;
      claudeError = error instanceof Error ? error.message : "Could not check Claude Code. Check again.";
      throw error;
    } finally {
      claudeBusy = false;
      claudeChecking = false;
      for (const resolve of claudeIdleWaiters.splice(0)) resolve();
      if (!disposed) {
        refreshSnapshot(); emitChange();
        if (context !== nativeContext() && claudeAvailable()) void runClaudeAction("read").catch(() => undefined);
      }
    }
  }

  const noteClaudeInstalled = (context: string, installed: boolean | undefined) => {
    if (installed === undefined || disposed || context !== nativeContext()) return;
    const stale = installed && claudeContext === context && claudeCodeMissing(claudeError);
    if (!stale && claudeInstalled === installed && claudeInstalledContext === context) return;
    if (stale) claudeError = null;
    claudeInstalled = installed;
    claudeInstalledContext = context;
    refreshSnapshot(); emitChange();
  };

  async function checkClaudeInstalled() {
    if (!claudeAvailable() || !claudeCanSignIn() || claudeBusy || claudeSignIn !== "idle") return;
    const { client } = nativeTarget();
    if (!client) return;
    const context = nativeContext();
    const signIn = await client.claudeCodeSignIn("status").catch(() => null);
    noteClaudeInstalled(context, signIn?.installed);
  }

  async function signInWithClaudeCode() {
    if (claudeBusy || claudeSignIn !== "idle") return;
    if (!claudeAvailable() || !claudeCanSignIn()) throw new Error("Claude Code sign-in is not available in this workspace.");
    const { client } = nativeTarget();
    if (!client) throw new Error("Choose a workspace to connect Claude Code.");
    const context = nativeContext();
    const run = ++claudeSignInRun;
    if (claudeContext !== context) { claudeIntegration = null; claudeVerified = false; claudeError = null; }
    claudeContext = context;
    const problem = claudeIntegration?.connections[0]?.status;
    const force = claudeError ? !claudeCodeMissing(claudeError) : problem?.status === "needs_auth" && !claudeCodeMissing(problem.message);
    claudeSignIn = force ? "browser" : "checking";
    claudeError = null;
    refreshSnapshot(); emitChange();
    const current = () => !disposed && run === claudeSignInRun && context === nativeContext() && claudeAvailable();
    let signedIn = false;
    try {
      let signIn = await client.claudeCodeSignIn("start", { force });
      noteClaudeInstalled(context, signIn.installed);
      while (signIn.status === "waiting") {
        await claudeWait(options.claudeCheckTiming?.signInPollMs ?? CLAUDE_CODE_SIGN_IN_POLL_MS);
        if (!current()) break;
        signIn = await client.claudeCodeSignIn("status");
        if (signIn.status === "waiting" && claudeSignIn === "checking" && current()) { claudeSignIn = "browser"; refreshSnapshot(); emitChange(); }
      }
      if (!current()) {
        if (run === claudeSignInRun) void client.claudeCodeSignIn("cancel").catch(() => undefined);
        return;
      }
      if (signIn.status === "failed") throw new Error(signIn.message);
      signedIn = signIn.status === "signed_in";
    } catch (error) {
      if (!current()) return;
      if (error instanceof JidaiServerError && error.code === "claude_code_not_installed") noteClaudeInstalled(context, false);
      claudeError = error instanceof JidaiServerError && error.status === 404
        ? "This Jidai server cannot open the Claude Code sign-in. Run claude auth login in a terminal, then connect."
        : error instanceof Error ? error.message : "Could not sign in to Claude Code. Sign in again.";
      throw error;
    } finally {
      if (run === claudeSignInRun && !signedIn) { claudeSignIn = "idle"; if (!disposed) { refreshSnapshot(); emitChange(); } }
    }
    if (!signedIn) return;
    claudeSignIn = "idle";
    return runClaudeAction("connect");
  }

  async function cancelClaudeSignIn() {
    if (claudeSignIn === "idle") return;
    claudeSignInRun += 1;
    claudeSignIn = "idle";
    refreshSnapshot(); emitChange();
    await nativeTarget().client?.claudeCodeSignIn("cancel").catch(() => undefined);
  }

  const loadProviderAuthMethods = async () => {
    const c = options.client();
    const native = claudeAvailable();
    if (!c && !native) throw new Error(t("providers.not_connected"));
    const nativeRead = !native ? Promise.resolve()
      : claudeBusy ? new Promise<void>((resolve) => { claudeIdleWaiters.push(resolve); })
      : runClaudeAction("read").catch(() => undefined);
    let methods: Record<string, ProviderAuthMethod[]> = {};
    let legacyError: unknown = null;
    try {
      if (c) {
        if (isEngineV2Client(c)) {
          const target = c.forProviderWorkspace(nativeTarget().workspaceId);
          if (target) {
            const [items] = await Promise.all([target.integration.list().then(unwrap), loadProviderCatalog(target.client, target.baseUrl)]);
            methods = buildProviderAuthMethods(integrationMethods(items, t("providers.api_key_label")), getProviderAuthProviders(), true);
          }
        } else {
          const [legacy] = await Promise.all([c.provider.auth().then(unwrap), loadProviderCatalog(c)]);
          methods = buildProviderAuthMethods(legacyProviderMethods(legacy), getProviderAuthProviders());
        }
      }
    } catch (error) {
      legacyError = error;
    }
    await nativeRead;
    const offered = claudeLoginOffered();
    if (legacyError || (!c && !offered)) {
      if (!offered) throw legacyError ?? new Error(t("providers.not_connected"));
      setStateField("providerAuthError", "Other provider connections could not be loaded. Close this window and retry from AI providers.");
    }
    if (offered) methods[CLAUDE_AGENT_HOST_PROVIDER_ID] = [{ type: "external", label: CLAUDE_CODE_NAME }, ...(methods[CLAUDE_AGENT_HOST_PROVIDER_ID] ?? [])];
    return methods;
  };

  async function startProviderAuth(
    providerId?: string,
    methodIndex?: number,
    answer?: ProviderAnswers,
  ): Promise<ProviderOAuthStartResult> {
    setStateField("providerAuthError", null);
    const c = options.client();
    if (!c) {
      throw new Error(t("providers.not_connected"));
    }
    try {
      const cachedMethods = state.providerAuthMethods;
      const authMethods = Object.keys(cachedMethods).length
        ? cachedMethods
        : await loadProviderAuthMethods();
      const providerIds = Object.keys(authMethods).sort();
      if (!providerIds.length) {
        throw new Error(t("providers.no_providers_available"));
      }

      const resolved = providerId?.trim() ?? "";
      if (!resolved) {
        throw new Error(t("providers.provider_id_required"));
      }

      const methods = authMethods[resolved];
      if (!methods || !methods.length) {
        throw new Error(`${t("providers.unknown_provider")}: ${resolved}`);
      }

      const oauthIndex =
        methodIndex !== undefined
          ? methodIndex
          : methods.find((method) => method.type === "oauth")?.methodIndex ?? -1;
      if (oauthIndex === -1) {
        throw new Error(
          `${t("providers.no_oauth_prefix")} ${resolved}. ${t("providers.use_api_key_suffix")}`,
        );
      }

      const selectedMethod = methods.find((method) => method.methodIndex === oauthIndex);
      if (!selectedMethod || selectedMethod.type !== "oauth") {
        throw new Error(`${t("providers.not_oauth_flow_prefix")} ${resolved}.`);
      }

      reportedOAuthConnections.delete(resolved);
      if (isEngineV2Client(c)) {
        const integration = requireProviderIntegration(c);
        if (!selectedMethod.methodID) throw new Error(t("providers.oauth_method_required"));
        const attempt = unwrap(await integration.connectOAuth({ integrationID: resolved, methodID: selectedMethod.methodID, answer }));
        if (!isRecord(attempt) || typeof attempt.attemptID !== "string" || typeof attempt.url !== "string"
          || typeof attempt.instructions !== "string" || (attempt.mode !== "auto" && attempt.mode !== "code")) {
          throw new Error("Jidai returned an invalid sign-in attempt.");
        }
        const attemptID = attempt.attemptID;
        return {
          methodIndex: oauthIndex, attemptID, paste: attempt.paste === true,
          authorization: { method: attempt.mode, url: attempt.url, instructions: attempt.instructions },
          cancel: () => { void integration.cancelOAuth({ integrationID: resolved, attemptID }).catch(() => undefined); },
        };
      }
      const auth = unwrap(
        await c.provider.oauth.authorize({ providerID: resolved, method: oauthIndex }),
      );
      return { methodIndex: oauthIndex, authorization: auth };
    } catch (error) {
      const message = describeProviderError(error, t("providers.connect_failed"));
      setStateField("providerAuthError", message);
      throw error instanceof Error ? error : new Error(message);
    }
  }

  const isIncompatiblePermissionsConfigError = (error: unknown, depth = 0): boolean => {
    if (depth > 5) return false;
    if (typeof error === "string") {
      try {
        const parsed: unknown = JSON.parse(error);
        return isIncompatiblePermissionsConfigError(parsed, depth + 1);
      } catch {
        return error.includes("V2 permissions are not supported by the old engine");
      }
    }
    if (!isRecord(error)) return false;
    return isIncompatiblePermissionsConfigError(error.message, depth + 1)
      || isIncompatiblePermissionsConfigError(error.data, depth + 1)
      || (Array.isArray(error.issues) && error.issues.some(
        (issue) => isRecord(issue) && isIncompatiblePermissionsConfigError(issue.message, depth + 1),
      ));
  };

  let providerRefreshGeneration = 0;

  async function refreshProviders(
    optionsArg?: {
      dispose?: boolean;
      force?: boolean;
      afterSignIn?: string;
      configChanged?: boolean;
    },
    isCurrent = () => !disposed,
  ) {
    const initialClient = options.client();
    if (!initialClient || !isCurrent()) return null;
    const generation = ++providerRefreshGeneration;
    const baseUrl = options.providerBaseUrl();
    const directory = options.selectedWorkspaceRoot();
    const workspaceId = nativeTarget().workspaceId;
    const scopeClient = (client: Client) => isEngineV2Client(client)
      ? client.forProviderWorkspace(workspaceId)
      : { client, baseUrl };
    const initialTarget = scopeClient(initialClient);
    if (!initialTarget) return null;
    const currentTarget = () => {
      const active = options.client() ?? initialClient;
      return active === initialClient ? initialTarget : scopeClient(active);
    };
    const isRefreshCurrent = () => !disposed && isCurrent()
      && generation === providerRefreshGeneration
      && workspaceId === nativeTarget().workspaceId
      && baseUrl === options.providerBaseUrl()
      && directory === options.selectedWorkspaceRoot();
    const force = Boolean(optionsArg?.dispose || optionsArg?.force || optionsArg?.afterSignIn || state.providerLoadState.error);
    setStateField("providerLoadState", { status: "loading", error: state.providerLoadState.error });

    const serverClient = options.jidaiServer.getSnapshot().jidaiServerClient;
    const liveCatalog = optionsArg?.dispose && serverClient
      ? await serverClient.getEngineV2PreviewStatus().then(status => status.enabled && status.chatRouting).catch(() => false)
      : false;
    if (optionsArg?.dispose && !liveCatalog) {
      const now = Date.now();
      const shouldDispose = Boolean(optionsArg?.configChanged)
        || now - lastGlobalProviderDisposeRefreshAt >= 10_000;
      const shouldUseServerReload = !(
        isDesktopRuntime() && options.selectedWorkspaceDisplay().workspaceType === "local"
      );
      let reloaded = false;
      if (shouldDispose) {
        lastGlobalProviderDisposeRefreshAt = now;
        if (shouldUseServerReload) {
          try {
            const jidaiSnapshot = options.jidaiServer.getSnapshot();
            const jidaiClient = jidaiSnapshot.jidaiServerClient;
            if (jidaiSnapshot.jidaiServerStatus === "connected" && jidaiClient) {
              const workspaceId =
                options.runtimeWorkspaceId()?.trim() ||
                (await options.ensureRuntimeWorkspaceId?.())?.trim() ||
                "";
              if (workspaceId) {
                try {
                  await jidaiClient.reloadEngine(workspaceId);
                } catch (error) {
                  const unreachable =
                    error instanceof JidaiServerError && error.code === "engine_down";
                  if (!unreachable || !isDesktopRuntime()) {
                    throw error;
                  }
                  await engineRestart({ diagnosticsCause: "provider-auth" });
                }
                reloaded = true;
              }
            }
          } catch {
          }
        }

        if (!reloaded) {
          try {
            unwrap(await initialTarget.client.instance.dispose());
          } catch {
          }
        }
      }

      try {
        const target = currentTarget();
        if (target && isRefreshCurrent()) await waitForHealthy(target.client, { timeoutMs: 8000, pollMs: 250 });
      } catch {
      }
    }

    if (!isRefreshCurrent()) return null;
    const target = currentTarget();
    if (!target) return null;
    try {
      const disabledProviders = await readManagedDisabledProviders({
        engineApi: target.client,
        jidaiClient: options.jidaiServer.getSnapshot().jidaiServerClient,
        workspaceId: options.runtimeWorkspaceId(),
        workspaceType: options.selectedWorkspaceDisplay().workspaceType,
      });
      if (!isRefreshCurrent()) return null;
      const cache = getReactQueryClient();
      const query = { client: target.client, baseUrl: target.baseUrl, directory, force };
      const signedIn = optionsArg?.afterSignIn;
      if (signedIn) {
        const preSignInQuery = cache.getQueryCache().find({ queryKey: providerListQueryKey(query), exact: true });
        if (preSignInQuery?.state.fetchStatus === "fetching") await preSignInQuery.promise?.catch(() => undefined);
        if (!isRefreshCurrent()) return null;
      }
      let list = await ensureProviderListQuery(cache, query);
      if (signedIn === "openai" && !disabledProviders.includes(signedIn)) {
        for (const delay of [250, 750, 1500]) {
          if (list.connected.includes(signedIn) || !isRefreshCurrent()) break;
          await new Promise<void>((resolve) => setTimeout(resolve, delay));
          if (!isRefreshCurrent()) return null;
          list = await ensureProviderListQuery(cache, query);
        }
      }
      if (!isRefreshCurrent()) return null;
      const updated = filterProviderList(list, disabledProviders);
      options.setDisabledProviders(disabledProviders);
      applyProviderListState(updated);
      setStateField("providerLoadState", { status: "ready", error: null });
      return updated;
    } catch (error) {
      if (isRefreshCurrent()) {
        setStateField("providerLoadState", {
          status: "error",
          error: t(isIncompatiblePermissionsConfigError(error)
            ? "settings.provider_load_incompatible_permissions"
            : "settings.provider_load_error"),
        });
      }
      return null;
    }
  }

  async function completeProviderAuthOAuth(
    providerId: string,
    methodIndex: number,
    code?: string,
    attemptID?: string,
  ) {
    setStateField("providerAuthError", null);
    const c = options.client();
    if (!c) {
      throw new Error(t("providers.not_connected"));
    }

    const resolved = providerId?.trim();
    if (!resolved) {
      throw new Error(t("providers.provider_id_required"));
    }

    if (!Number.isInteger(methodIndex) || methodIndex < 0) {
      throw new Error(t("providers.oauth_method_required"));
    }

    const waitForProviderConnection = async (timeoutMs = 15000, pollMs = 2000) => {
      const startedAt = Date.now();
      while (Date.now() - startedAt < timeoutMs) {
        try {
          const updated = await refreshProviders({ dispose: true });
          const connected = new Set(updated?.connected ?? []);
          if (connected.has(resolved)) {
            return true;
          }
        } catch {
        }
        await new Promise((resolve) => setTimeout(resolve, pollMs));
      }
      return false;
    };

    const isPendingOauthError = (error: unknown) => {
      const text = error instanceof Error ? error.message : String(error ?? "");
      return /request timed out/i.test(text) || /ProviderAuthOauthMissing/i.test(text);
    };

    try {
      const trimmedCode = code?.trim();
      const workspaceId = options.runtimeWorkspaceId();
      if (isEngineV2Client(c)) {
        if (!attemptID) throw new Error("Jidai sign-in attempt is missing.");
        const context = nativeContext();
        const integration = requireProviderIntegration(c);
        const attempt = { integrationID: resolved, attemptID };
        if (trimmedCode) assertNoClientError(await integration.completeOAuth({ ...attempt, code: trimmedCode }));
        const status = unwrap(await integration.oauthStatus(attempt));
        if (!isRecord(status)) throw new Error("Jidai returned an invalid sign-in status.");
        if (status.status === "pending") return { connected: false, pending: true };
        if (status.status === "expired") throw new Error("Sign-in expired. Start again to reconnect.");
        if (status.status !== "complete") throw new Error(typeof status.message === "string" ? status.message : "Sign-in failed.");
        if (workspaceId) useProviderCredentialHealth.getState().changed(workspaceId, resolved);
        reportOAuthConnected(resolved);
        await Promise.all([
          refreshProviders({ afterSignIn: resolved }, () => !disposed && nativeContext() === context),
          refreshDeviceAccounts(),
        ]);
        return { connected: true, message: `${t("status.connected")} ${resolved}` };
      }
      const result = await c.provider.oauth.callback({
        providerID: resolved,
        method: methodIndex,
        code: trimmedCode || undefined,
      });
      assertNoClientError(result);
      if (workspaceId) useProviderCredentialHealth.getState().changed(workspaceId, resolved);
      const updated = await refreshProviders({ dispose: true });
      const connectedNow = Array.isArray(updated?.connected) && updated.connected.includes(resolved);
      if (connectedNow) {
        reportOAuthConnected(resolved);
        return { connected: true, message: `${t("status.connected")} ${resolved}` };
      }
      const connected = await waitForProviderConnection();
      if (connected) {
        reportOAuthConnected(resolved);
        return { connected: true, message: `${t("status.connected")} ${resolved}` };
      }
      return { connected: false, pending: true };
    } catch (error) {
      if (!isEngineV2Client(c) && isPendingOauthError(error)) {
        const updated = await refreshProviders({ dispose: true });
        if (Array.isArray(updated?.connected) && updated.connected.includes(resolved)) {
          reportOAuthConnected(resolved);
          return { connected: true, message: `${t("status.connected")} ${resolved}` };
        }
        const connected = await waitForProviderConnection();
        if (connected) {
          reportOAuthConnected(resolved);
          return { connected: true, message: `${t("status.connected")} ${resolved}` };
        }
        return { connected: false, pending: true };
      }
      const message = describeProviderError(error, t("providers.oauth_failed"));
      setStateField("providerAuthError", message);
      throw error instanceof Error ? error : new Error(message);
    }
  }

  async function submitProviderApiKey(providerId: string, apiKey: string, answer?: ProviderAnswers, replaceID?: string) {
    if (providerId === CLAUDE_AGENT_PROVIDER_ID) throw new Error("Claude Code uses its own sign-in, not an API key.");
    setStateField("providerAuthError", null);
    const c = options.client();
    if (!c) {
      throw new Error(t("providers.not_connected"));
    }

    const trimmed = apiKey.trim();
    if (!trimmed) {
      throw new Error(t("providers.api_key_required"));
    }

    setStateField("providerAuthBusy", true);
    try {
      const integration = isEngineV2Client(c) ? requireProviderIntegration(c) : null;
      const workspaceId = options.runtimeWorkspaceId();
      if (replaceID) {
        if (!integration) throw new ProviderAccessError(disconnectError(409));
        const result = await integration.replaceKey({ integrationID: providerId, credentialID: replaceID, key: trimmed, answer });
        if (result.error !== undefined) {
          await refreshDeviceAccounts();
          throw new ProviderAccessError(result.response.status === 422
            ? "The new key couldn’t be saved. Your previous key is still stored."
            : result.response.status === 403 ? "Only a workspace owner can replace this key."
            : "Couldn’t confirm the replacement. Check your saved accounts before trying again.");
        }
      } else if (integration) {
        assertNoClientError(await integration.connectKey({ integrationID: providerId, key: trimmed, answer }));
      } else {
        assertNoClientError(await c.auth.set({ providerID: providerId, auth: { type: "api", key: trimmed } }));
      }
      featureAnalytics.providerConnected(providerId, "api_key");
      if (workspaceId) useProviderCredentialHealth.getState().changed(workspaceId, providerId);
      await refreshProviders(isEngineV2Client(c) ? { force: true } : { dispose: true });
      await refreshDeviceAccounts();
      return `${t("status.connected")} ${providerId}`;
    } catch (error) {
      const message = describeProviderError(error, t("providers.save_api_key_failed"));
      setStateField("providerAuthError", message);
      throw error instanceof Error ? error : new Error(message);
    } finally {
      setStateField("providerAuthBusy", false);
    }
  }

  async function changeProviderAccount(providerId: string, credentialID: string, label?: string) {
    const client = options.client();
    if (!client || !isEngineV2Client(client)) throw new ProviderAccessError(disconnectError(409));
    const workspaceId = options.runtimeWorkspaceId();
    const context = nativeContext();
    const integration = requireProviderIntegration(client);
    const account = { integrationID: providerId, credentialID };
    const result = label === undefined
      ? await integration.activateAccount(account)
      : await integration.renameAccount({ ...account, label });
    if (result.error !== undefined) {
      await refreshDeviceAccounts();
      throw new ProviderAccessError(result.response.status === 403
        ? "Only a folder owner can change this account."
        : "Couldn’t confirm this change. Check the account list and try again.");
    }
    if (label === undefined && workspaceId) useProviderCredentialHealth.getState().changed(workspaceId, providerId);
    await refreshDeviceAccounts();
    if (label === undefined && !disposed && nativeContext() === context) {
      await refreshProviders({ force: true }, () => !disposed && nativeContext() === context);
    }
  }

  async function disconnectProvider(providerId: string, credentialID?: string) {
    if (providerId === CLAUDE_AGENT_PROVIDER_ID) return runClaudeAction("disconnect");
    setStateField("providerAuthError", null);
    const c = options.client();
    if (!c) {
      throw new Error(t("providers.not_connected"));
    }

    const resolved = providerId.trim();
    if (!resolved) {
      throw new Error(t("providers.provider_id_required"));
    }

    const workspaceKey = currentWorkspaceKey();
    const baseUrl = options.providerBaseUrl();
    const isCurrentWorkspace = () => !disposed
      && workspaceKey === currentWorkspaceKey()
      && baseUrl === options.providerBaseUrl();
    const requireDiscovery = (updated: ProviderListResponse | null, requireDisconnected = false) => {
      if (!isCurrentWorkspace() || !updated || !Array.isArray(updated.all) || !Array.isArray(updated.connected)
        || (requireDisconnected && updated.connected.includes(resolved))) {
        throw new Error(t("providers.disconnect_unverified"));
      }
      return updated;
    };

    try {
      await removeProviderAuthCredentials(resolved, credentialID);
      const updated = requireDiscovery(await refreshProviders({ dispose: true }, isCurrentWorkspace));
      if (updated.connected.includes(resolved)) {
        if (credentialID) return "Account disconnected. Another connection is still available.";
        const stillConnected = updated.all.find((provider) => provider.id === resolved);
        if (!isEngineV2Client(c) && stillConnected && stillConnected.source !== "env") {
          const configChanged = await ensureProjectProviderDisabledState(resolved, true);
          requireDiscovery(await refreshProviders({ dispose: true, configChanged }, isCurrentWorkspace), true);
          removeProviderFromState(resolved);
          return `${t("providers.disconnected_prefix")} ${resolved}`;
        }
        return `Removed stored credentials for ${resolved}${t("providers.still_connected_suffix")}`;
      }
      removeProviderFromState(resolved);
      return `${t("providers.disconnected_prefix")} ${resolved}`;
    } catch (error) {
      const message = describeProviderError(error, t("providers.disconnect_failed"));
      setStateField("providerAuthError", message);
      throw error instanceof Error ? error : new Error(message);
    }
  }

  async function enableProvider(providerId: string) {
    setStateField("providerAuthError", null);
    const resolved = providerId.trim();
    if (!resolved) {
      throw new Error(t("providers.provider_id_required"));
    }
    const workspaceKey = currentWorkspaceKey();
    const baseUrl = options.providerBaseUrl();
    const isCurrentWorkspace = () => !disposed
      && workspaceKey === currentWorkspaceKey()
      && baseUrl === options.providerBaseUrl();
    try {
      const configChanged = await ensureProjectProviderDisabledState(resolved, false);
      await refreshProviders({ dispose: true, configChanged }, isCurrentWorkspace);
      return `${t("providers.enabled_prefix")} ${resolved}`;
    } catch (error) {
      const message = describeProviderError(error, t("providers.enable_failed"));
      setStateField("providerAuthError", message);
      throw error instanceof Error ? error : new Error(message);
    }
  }

  async function disableProvider(providerId: string) {
    setStateField("providerAuthError", null);
    const resolved = providerId.trim();
    if (!resolved) {
      throw new Error(t("providers.provider_id_required"));
    }
    const workspaceKey = currentWorkspaceKey();
    const baseUrl = options.providerBaseUrl();
    const isCurrentWorkspace = () => !disposed
      && workspaceKey === currentWorkspaceKey()
      && baseUrl === options.providerBaseUrl();
    try {
      const configChanged = await ensureProjectProviderDisabledState(resolved, true);
      await refreshProviders({ dispose: true, configChanged }, isCurrentWorkspace);
      return `${t("providers.disconnected_prefix")} ${resolved}`;
    } catch (error) {
      const message = describeProviderError(error, t("providers.disconnect_failed"));
      setStateField("providerAuthError", message);
      throw error instanceof Error ? error : new Error(message);
    }
  }

  async function openProviderAuthModal(optionsArg?: {
    returnFocusTarget?: ProviderReturnFocusTarget;
    preferredProviderId?: string;
  }) {
    mutateState((current) => ({
      ...current,
      providerAuthReturnFocusTarget: optionsArg?.returnFocusTarget ?? "none",
      providerAuthPreferredProviderId: optionsArg?.preferredProviderId?.trim() || null,
      providerAuthBusy: true,
      providerAuthError: null,
    }));

    try {
      const methods = await loadProviderAuthMethods();
      mutateState((current) => ({
        ...current,
        providerAuthMethods: methods,
        providerAuthModalOpen: true,
      }));
    } catch (error) {
      const message = describeProviderError(error, t("providers.load_failed"));
      if (!options.client()) {
        mutateState((current) => ({
          ...current,
          providerAuthPreferredProviderId: null,
          providerAuthReturnFocusTarget: "none",
          providerAuthError: message,
        }));
        throw error;
      }
      mutateState((current) => ({
        ...current,
        providerAuthMethods: {},
        providerAuthPreferredProviderId: null,
        providerAuthModalOpen: true,
        providerAuthError: message,
      }));
    } finally {
      setStateField("providerAuthBusy", false);
    }
  }

  function closeProviderAuthModal(optionsArg?: { restorePromptFocus?: boolean }) {
    const shouldFocusPrompt =
      optionsArg?.restorePromptFocus ?? state.providerAuthReturnFocusTarget === "composer";
    mutateState((current) => ({
      ...current,
      providerAuthModalOpen: false,
      providerAuthError: null,
      providerAuthPreferredProviderId: null,
      providerAuthReturnFocusTarget: "none",
    }));
    if (shouldFocusPrompt) {
    }
  }

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  const currentWorkspaceKey = () =>
    `${options.selectedWorkspaceRoot().trim()}::${options.runtimeWorkspaceId() ?? ""}`;

  const syncFromOptions = () => {
    if (disposed) return;
    const workspaceId = options.runtimeWorkspaceId();
    if (workspaceId && options.providerBaseUrl().trim()) useProviderCredentialHealth.getState().bindWorkspace(workspaceId, providerCredentialScope(options.providerBaseUrl()));
    if (claudeAvailable() && !claudeBusy && claudeContext !== nativeContext()) {
      void runClaudeAction("read").catch(() => undefined);
    }
    refreshSnapshot();
    emitChange();
  };

  const start = () => {
    if (started) return;
    disposed = false;
    started = true;
    refreshSnapshot();
    emitChange();
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    started = false;
    if (claudeFollowUp) { clearTimeout(claudeFollowUp); claudeFollowUp = null; }
    for (const resolve of claudeIdleWaiters.splice(0)) resolve();
    claudeSignInRun += 1;
    listeners.clear();
  };

  refreshSnapshot();

  return {
    subscribe,
    getSnapshot: () => snapshot,
    start,
    dispose,
    syncFromOptions,
    startProviderAuth,
    connectClaudeAgent: () => runClaudeAction("connect"),
    signInClaudeAgent: () => signInWithClaudeCode(),
    cancelClaudeAgentSignIn: () => cancelClaudeSignIn(),
    checkClaudeAgentInstalled: () => checkClaudeInstalled(),
    refreshProviders,
    completeProviderAuthOAuth,
    submitProviderApiKey,
    changeProviderAccount,
    disconnectProvider,
    enableProvider,
    disableProvider,
    ensureProjectProviderDisabledState,
    openProviderAuthModal,
    closeProviderAuthModal,
  };
}

export function useProviderAuthStoreSnapshot(store: ProviderAuthStore) {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
