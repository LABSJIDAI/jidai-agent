import { useCallback, useEffect, useMemo, useRef } from "react";

import type { Client, ProviderListItem, WorkspaceDisplay } from "@/app/types";
import type { ResolvedWorkspaceEndpoint } from "@/app/lib/workspace-endpoint";
import { useReloadCoordinator } from "@/react-app/shell/reload-coordinator";
import { type RouteWorkspace, workspaceLabel } from "@/react-app/shell/route-workspaces";
import { createSessionJidaiServer, type SessionServerEndpoint } from "./session-jidai-server";
import { createProviderAuthStore, useProviderAuthStoreSnapshot } from "./store";
import { useLiveProviderSync } from "./use-live-provider-sync";

const emptyWorkspaceDisplay: WorkspaceDisplay = {
  id: "",
  name: "",
  path: "",
  preset: "default",
  workspaceType: "local",
};

export type UseSessionProviderAuthInput = {
  engineApi: Client | null;
  engineUrl: string;
  providers: ProviderListItem[];
  providerDefaults: Record<string, string>;
  providerConnectedIds: string[];
  disabledProviderIds: string[];
  selectedWorkspace: RouteWorkspace | null | undefined;
  selectedWorkspaceEndpoint: ResolvedWorkspaceEndpoint | null;
  selectedWorkspaceRoot: string;
  engineRootServer?: SessionServerEndpoint | null;
  localServerHostToken?: string;
  localServerGeneration?: number | null;
  setProviders: (value: ProviderListItem[]) => void;
  setProviderDefaults: (value: Record<string, string>) => void;
  setProviderConnectedIds: (value: string[]) => void;
  setDisabledProviderIds: (value: string[]) => void;
};

export function useSessionProviderAuth(input: UseSessionProviderAuthInput) {
  const {
    engineApi,
    engineUrl,
    providers,
    providerDefaults,
    providerConnectedIds,
    disabledProviderIds,
    selectedWorkspace,
    selectedWorkspaceEndpoint,
    selectedWorkspaceRoot,
    engineRootServer,
    localServerHostToken,
    localServerGeneration,
    setProviders,
    setProviderDefaults,
    setProviderConnectedIds,
    setDisabledProviderIds,
  } = input;
  const liveProviderSync = useLiveProviderSync(
    selectedWorkspaceEndpoint?.client ?? engineRootServer?.client ?? null,
    engineUrl,
  );
  const liveProviderSyncRef = useRef(liveProviderSync);
  liveProviderSyncRef.current = liveProviderSync;
  const reloadCoordinator = useReloadCoordinator();
  const { markReloadRequired } = reloadCoordinator;
  const onboardingProviderAuthPendingRef = useRef(false);

  const stateRef = useRef({
    engineApi,
    engineUrl,
    providers,
    providerDefaults,
    providerConnectedIds,
    disabledProviderIds,
    selectedWorkspace,
    selectedWorkspaceEndpoint,
    selectedWorkspaceRoot,
    engineRootServer,
    localServerHostToken,
    localServerGeneration,
  });
  stateRef.current = {
    engineApi,
    engineUrl,
    providers,
    providerDefaults,
    providerConnectedIds,
    disabledProviderIds,
    selectedWorkspace,
    selectedWorkspaceEndpoint,
    selectedWorkspaceRoot,
    engineRootServer,
    localServerHostToken,
    localServerGeneration,
  };

  const store = useMemo(
    () =>
      createProviderAuthStore({
        nativeJidaiClient: () => stateRef.current.selectedWorkspaceEndpoint?.client ?? null,
        nativeWorkspaceId: () => stateRef.current.selectedWorkspaceEndpoint?.workspaceId ?? null,
        client: () => stateRef.current.engineApi,
        providers: () => stateRef.current.providers,
        providerDefaults: () => stateRef.current.providerDefaults,
        providerConnectedIds: () => stateRef.current.providerConnectedIds,
        disabledProviders: () => stateRef.current.disabledProviderIds,
        providerBaseUrl: () => stateRef.current.engineUrl,
        selectedWorkspaceDisplay: () =>
          stateRef.current.selectedWorkspace
            ? ({
                ...stateRef.current.selectedWorkspace,
                name: workspaceLabel(stateRef.current.selectedWorkspace),
              } as WorkspaceDisplay)
            : emptyWorkspaceDisplay,
        selectedWorkspaceRoot: () => stateRef.current.selectedWorkspaceRoot,
        runtimeWorkspaceId: () => stateRef.current.selectedWorkspaceEndpoint?.workspaceId ?? null,
        jidaiServer: createSessionJidaiServer({
          endpoint: () => stateRef.current.selectedWorkspaceEndpoint ?? stateRef.current.engineRootServer ?? null,
          hostToken: () => stateRef.current.localServerHostToken ?? "",
          generation: () => stateRef.current.localServerGeneration ?? null,
        }),
        setProviders,
        setProviderDefaults,
        setProviderConnectedIds,
        setDisabledProviders: setDisabledProviderIds,
        markEngineConfigReloadRequired: () => {
          markReloadRequired("config", {
            type: "config",
            name: "jidai-code.json",
            action: "updated",
          });
        },
      }),
    [markReloadRequired],
  );
  // A live engine says by itself when its models change. An older one is asked again.
  const refreshModels = useCallback(async () => {
    if (!liveProviderSyncRef.current) await store.refreshProviders({ force: true });
  }, [store]);

  useEffect(() => { store.syncFromOptions(); }, [store]);

  useEffect(() => {
    store.start();
    return () => {
      store.dispose();
    };
  }, [store]);

  useEffect(() => {
    store.syncFromOptions();
  }, [
    engineApi,
    localServerHostToken,
    localServerGeneration,
    selectedWorkspace?.id,
    selectedWorkspace?.workspaceType,
    selectedWorkspaceEndpoint?.baseUrl,
    selectedWorkspaceEndpoint?.token,
    selectedWorkspaceEndpoint?.workspaceId,
    selectedWorkspaceRoot,
    engineRootServer?.baseUrl,
    store,
  ]);

  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.includes("onboarding=1")) return;
    window.location.hash = hash.replace(/[?&]onboarding=1/, "");
    onboardingProviderAuthPendingRef.current = true;
  }, []);

  useEffect(() => {
    if (!onboardingProviderAuthPendingRef.current) return;
    if (!selectedWorkspaceEndpoint) return;
    onboardingProviderAuthPendingRef.current = false;
    void store.openProviderAuthModal({ returnFocusTarget: "composer" });
  }, [selectedWorkspaceEndpoint, store]);

  const snapshot = useProviderAuthStoreSnapshot(store);

  return {
    store,
    snapshot,
    refreshModels,
    liveProviderSync,
  };
}
