
import { useCallback, useContext, useEffect, useMemo, useRef } from "react";
import type { Client, ModelOption, ModelRef } from "@/app/types";
import { newProvidersEvent } from "@/app/lib/provider-events";
import { useProviderListQuery } from "@/react-app/infra/provider-list-query";
import { modelRefKey, useModelCollectionsStore } from "../session/models/model-collections-store";
import { buildModelCatalog, resolveRetainedSelection, runtimeModelOptions, withoutBlockedSelection } from "./catalog";
import { type ModelPickerCatalogState, type RetainedModelSelection } from "./model-catalog";
import { DisabledProvidersContext } from "./disabled-providers";

export type UseModelCatalogInput = {
  client: Client | null;
  baseUrl: string;
  directory?: string;
  enabled: boolean;
  refreshWhen?: boolean;
  fallbackOptions?: readonly ModelOption[];
  disabledProviders?: readonly string[];
  isNewProvider?: (providerId: string) => boolean;
  current?: ModelRef;
};

export type ModelCatalogView = {
  options: ModelOption[];
  knownOptions: ModelOption[];
  actionOptions: ModelOption[];
  catalogState: ModelPickerCatalogState;
  retainedSelection?: RetainedModelSelection;
  currentOption?: ModelOption;
  error: unknown;
};

export function providerListLoadState(input: {
  isError: boolean;
  isPending: boolean;
  isPlaceholderData: boolean;
  active: boolean;
}): ModelPickerCatalogState["state"] {
  if (input.isError) return "error";
  if (input.isPlaceholderData || (input.active && input.isPending)) return "loading";
  return "ready";
}

export function useModelCatalog(input: UseModelCatalogInput): ModelCatalogView {
  const providers = useProviderListQuery({ client: input.client, baseUrl: input.baseUrl, directory: input.directory || undefined, enabled: input.enabled && Boolean(input.client), showSavedWhileLoading: true });
  const refetch = providers.refetch;
  const refreshOnOpen = input.refreshWhen && input.client;
  useEffect(() => {
    if (refreshOnOpen) void refetch();
  }, [refreshOnOpen, refetch]);
  const refreshOnProviderChange = Boolean(input.client);
  useEffect(() => {
    if (!refreshOnProviderChange) return;
    const refresh = () => { void refetch(); };
    window.addEventListener(newProvidersEvent, refresh);
    return () => window.removeEventListener(newProvidersEvent, refresh);
  }, [refreshOnProviderChange, refetch]);

  const runtime = useMemo(() => providers.data?.all ? runtimeModelOptions(providers.data, input.isNewProvider) : null, [providers.data, input.isNewProvider]);
  const catalog = useMemo(() => buildModelCatalog({
    runtime, fallback: input.fallbackOptions, disabledProviders: input.disabledProviders,
  }), [runtime, input.fallbackOptions, input.disabledProviders]);

  const catalogState: ModelPickerCatalogState = {
    state: providerListLoadState({ ...providers, active: Boolean(input.client) && input.enabled }),
    lastVerifiedAt: providers.dataUpdatedAt || undefined,
    refreshing: providers.isFetching,
    onRetry: input.client ? () => refetch() : undefined,
  };

  const identityScope = JSON.stringify([input.baseUrl]);
  const remembered = useRef<{ scope: string; option: ModelOption } | null>(null);
  const current = input.current;
  const selectable = current ? catalog.find((option) => modelRefKey(option) === modelRefKey(current) && !option.disabled) : undefined;
  useEffect(() => { if (selectable) remembered.current = { scope: identityScope, option: selectable }; }, [selectable, identityScope]);
  const rememberedOption = remembered.current?.scope === identityScope ? remembered.current.option : undefined;
  const retainedSelection = current ? resolveRetainedSelection({
    current, catalog, remembered: rememberedOption,
    catalogState: catalogState.state,
  }) : undefined;
  const options = useMemo(() => withoutBlockedSelection(catalog, retainedSelection), [catalog, retainedSelection?.model.providerID, retainedSelection?.model.modelID, retainedSelection?.reason]);
  return {
    options, knownOptions: catalog, actionOptions: options, catalogState, retainedSelection,
    currentOption: selectable ?? (current ? catalog.find((option) => modelRefKey(option) === modelRefKey(current)) ?? (rememberedOption && modelRefKey(rememberedOption) === modelRefKey(current) ? rememberedOption : undefined) : undefined),
    error: providers.error,
  };
}

export function useModelChoice() {
  const disabledProviders = useContext(DisabledProvidersContext);
  const choose = useCallback((option: ModelOption, commit: () => void) => {
    if (option.disabled || disabledProviders.includes(option.providerID)) return;
    useModelCollectionsStore.getState().recordRecent(option);
    commit();
  }, [disabledProviders]);
  return { choose, disabledProviders };
}
