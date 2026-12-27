import { FAST_DEFAULT_VARIANT } from "@jidai/types/cloud-model-fast";
import { getModelBehaviorControls, getModelBehaviorSelection } from "@/app/lib/model-behavior";
import type { ModelOption, ModelRef } from "@/app/types";
import { modelRefKey, nextFavoriteModel } from "../session/models/model-collections-store";

export type ModelPickerCatalogState = {
  state: "loading" | "ready" | "error";
  lastVerifiedAt?: number;
  refreshing?: boolean;
  onRetry?: () => void | Promise<unknown>;
};
export type RetainedModelSelection = {
  model: ModelRef;
  title?: string;
  description?: string;
  reason: "unavailable" | "disabled";
};
export function retainedModelCopy(reason: RetainedModelSelection["reason"]) {
  switch (reason) {
    case "disabled": return { subtitle: "disabled in AI providers", detail: "Turn this provider back on in AI providers, or choose another model." };
    case "unavailable": return { subtitle: "no longer available here", detail: "Your saved model isn’t available here anymore." };
  }
}
export function nonDefaultModelSummary(value: string | null, label: string) {
  return value !== null ? label : null;
}

export function modelTriggerSettings(input: {
  model: ModelRef;
  named: boolean;
  verified: boolean;
  options: readonly { value: string | null; label: string; description?: string }[];
  value: string | null;
}): { summary: string | null; fast: boolean } {
  if (!input.named) return { summary: null, fast: false };
  const selection = getModelBehaviorSelection(input.options, input.value);
  const controls = getModelBehaviorControls(selection.options, selection.value);
  if (controls.fast) {
    return { fast: true, summary: input.value === FAST_DEFAULT_VARIANT ? null : controls.options.find((option) => option.value === input.value)?.label ?? null };
  }
  const listed = selection.options.some((option) => option.value === input.value);
  return { fast: false, summary: listed || input.verified ? nonDefaultModelSummary(input.value, selection.label) : null };
}

export const EXPLICIT_MODEL_CHOICE_KEY = "jidai.modelChoice.explicit";
export function markExplicitModelChoice() {
  try { window.localStorage.setItem(EXPLICIT_MODEL_CHOICE_KEY, "1"); } catch {}
}
function isOpaqueModelId(value: string) {
  return /^(gwm|ipr)_/.test(value);
}

export function modelTitle(model: ModelRef & { title?: string; description?: string }) {
  const name = model.title?.trim() || model.modelID;
  if (!isOpaqueModelId(name)) return name;
  const provider = model.description?.trim();
  return provider ? `${provider} model` : "Model";
}

export function publicModelTitle(model: ModelRef & { title?: string }): string | undefined {
  const title = model.title?.trim();
  if (!title || title === model.modelID || isOpaqueModelId(title)) return undefined;
  return title;
}

const MODEL_MAKERS: readonly [RegExp, string][] = [
  [/\bclaude\b/, "anthropic"], [/\b(gpt|codex|o[1-9])(\b|-|\d)/, "openai"], [/\b(gemini|gemma)\b/, "google"],
  [/\bgrok\b/, "xai"], [/\bllama\b/, "meta"], [/\b(mistral|codestral|devstral|magistral)\b/, "mistral"], [/\bdeepseek\b/, "deepseek"],
];

export function modelMakerId(model: ModelRef & { title?: string }): string | null {
  const text = `${model.title ?? ""} ${model.modelID}`.toLowerCase();
  return MODEL_MAKERS.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

export function modelSubtitle(model: ModelOption) {
  return model.description?.trim() ?? "";
}

export function orderedModelPins(options: readonly ModelOption[], personal: readonly ModelRef[]) {
  const available = options.filter((option) => !option.disabled);
  const byKey = new Map(available.map((option) => [modelRefKey(option), option]));
  const ordered = personal.flatMap((model) => { const option = byKey.get(modelRefKey(model)); return option ? [option] : []; });
  return [...new Map(ordered.map((option) => [modelRefKey(option), option])).values()];
}

export function nextPinnedModel(options: readonly ModelOption[], personal: readonly ModelRef[], current: ModelRef | null) {
  return nextFavoriteModel(orderedModelPins(options, personal), current);
}

export type ModelGroup = { value: string; items: ModelOption[] };
export function modelGroups(options: readonly ModelOption[], personal: readonly ModelRef[], recent: readonly ModelRef[], query = ""): ModelGroup[] {
  const groups: ModelGroup[] = [];
  const shown = new Set<string>();
  const search = query.trim().toLowerCase();
  const available = options.filter((option) => !option.disabled);
  const add = (value: string, candidates: readonly ModelOption[], claim = true) => {
    const items = candidates.filter((option) => {
      const key = modelRefKey(option);
      if (shown.has(key) || (search && !`${modelTitle(option)} ${modelSubtitle(option)} ${key}`.toLowerCase().includes(search))) return false;
      if (claim) shown.add(key);
      return true;
    });
    if (items.length) groups.push({ value, items });
  };
  add("Pinned", orderedModelPins(available, personal));
  add("Recent", recent.flatMap((model) => available.filter((option) => modelRefKey(option) === modelRefKey(model))), false);
  const providers = [...new Set(available.map((option) => option.providerID))].sort((a, b) => {
    const name = (id: string) => available.find((option) => option.providerID === id)?.description || id;
    return name(a).localeCompare(name(b));
  });
  for (const id of providers) {
    const models = available.filter((option) => option.providerID === id).sort((a, b) => modelTitle(a).localeCompare(modelTitle(b)));
    add(models[0]?.description || id, models);
  }
  return groups;
}

export function nextAvailableModel(
  options: readonly ModelOption[],
  personal: readonly ModelRef[],
  recent: readonly ModelRef[],
  unavailable: ModelRef,
  usable: (model: ModelOption) => boolean = () => true,
): ModelOption | null {
  const skip = modelRefKey(unavailable);
  return modelGroups(options, personal, recent).flatMap((group) => group.items)
    .find((option) => modelRefKey(option) !== skip && usable(option)) ?? null;
}

export function isPinModelShortcut(event: { key: string; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean }) {
  return event.key.toLowerCase() === "p" && event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey;
}
