import type { ModelOption, ModelRef } from "@/app/types";
import { getModelBehaviorSummary } from "@/app/lib/model-behavior";
import { getConnectedProviderItems } from "@/react-app/infra/provider-list-query";
import { markDisabledModelOptions, mergeModelOptions } from "../connections/provider-auth/assigned-model-options";
import { modelRefKey } from "../session/models/model-collections-store";
import { type ModelPickerCatalogState, type RetainedModelSelection } from "./model-catalog";

type ProviderList = Parameters<typeof getConnectedProviderItems>[0];

function costsNothing(model: { cost?: { input?: number; output?: number } }) {
  return model.cost?.input === 0 && model.cost?.output === 0;
}

export function runtimeModelOptions(data: ProviderList, isNewProvider: (providerId: string) => boolean = () => false): ModelOption[] {
  return getConnectedProviderItems(data).flatMap((provider) => Object.entries(provider.models).map(([id, model]): ModelOption => {
    const summary = getModelBehaviorSummary(provider.id, model, null, provider.name);
    const ref = { providerID: provider.id, modelID: id };
    return {
      ...ref, title: model.name || id, description: provider.name,
      behaviorTitle: summary.title, behaviorLabel: summary.label, behaviorDescription: summary.description,
      behaviorValue: summary.value, behaviorOptions: summary.options,
      isFree: costsNothing(model),
      ...(isNewProvider(provider.id) ? { isRecommended: true } : {}),
    };
  }));
}

export type ModelCatalogInput = {
  runtime: readonly ModelOption[] | null;
  fallback?: readonly ModelOption[];
  disabledProviders?: readonly string[];
};

export function buildModelCatalog(input: ModelCatalogInput): ModelOption[] {
  return markDisabledModelOptions(mergeModelOptions(input.runtime ?? [], input.fallback ?? []), input.disabledProviders ?? []);
}

export type RetainedSelectionInput = {
  current: ModelRef;
  catalog: readonly ModelOption[];
  remembered?: ModelOption;
  catalogState: ModelPickerCatalogState["state"];
};

export function resolveRetainedSelection(input: RetainedSelectionInput): RetainedModelSelection | undefined {
  const { current } = input;
  if (!current.providerID || !current.modelID) return undefined;
  const key = modelRefKey(current);
  if (input.catalog.some((option) => modelRefKey(option) === key && !option.disabled)) return undefined;
  const known = input.catalog.find((option) => modelRefKey(option) === key)
    ?? (input.remembered && modelRefKey(input.remembered) === key ? input.remembered : undefined);
  if (input.catalogState === "loading") return undefined;
  return {
    model: current,
    title: known?.title,
    description: known?.description,
    reason: (known?.disabled ? "disabled" : "unavailable"),
  };
}

export function withoutBlockedSelection(options: readonly ModelOption[], retained: RetainedModelSelection | undefined): ModelOption[] {
  if (retained?.reason !== "disabled") return [...options];
  return options.filter((option) => modelRefKey(option) !== modelRefKey(retained.model));
}
