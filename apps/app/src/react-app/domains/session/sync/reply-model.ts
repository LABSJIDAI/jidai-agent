import type { UIMessage } from "ai";
import { isOpaqueProviderId } from "@jidai/ui/provider-icon";
import { modelMakerId } from "@/react-app/domains/models/model-catalog";

function field(value: unknown, key: string): unknown {
  return value && typeof value === "object" ? Reflect.get(value, key) : undefined;
}
function text(value: unknown) { return typeof value === "string" && value.trim() ? value.trim() : undefined; }

export function replyStoppedFromInfo(info: unknown) {
  return field(info, "role") === "assistant" && field(info, "stopped") === true;
}

export function replyModelFromInfo(info: unknown) {
  if (field(info, "role") !== "assistant") return undefined;
  const resolved = field(info, "resolvedModel");
  const model = field(info, "model");
  const resolvedModelID = text(field(resolved, "modelID")) ?? text(field(resolved, "id")) ?? text(field(info, "resolvedModelID"));
  const requestedModelID = text(field(info, "modelID")) ?? text(field(model, "id"));
  const requestedProviderID = text(field(info, "providerID")) ?? text(field(model, "providerID"));
  const modelID = resolvedModelID ?? requestedModelID;
  const providerID = text(field(resolved, "providerID")) ?? text(field(info, "resolvedProviderID")) ?? requestedProviderID;
  const name = text(field(resolved, "name"));
  if (!modelID) return undefined;
  return { modelID, ...(providerID ? { providerID } : {}),
    ...(requestedModelID ? { requestedModelID } : {}),
    ...(requestedProviderID ? { requestedProviderID } : {}),
    ...(resolvedModelID ? { resolved: true, ...(name ? { name } : {}) } : {}),
  };
}

export function mergeReplyMetadata(previous: unknown, next: unknown) {
  const record = (value: unknown): object => value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const previousModel = field(field(previous, "engine"), "replyModel");
  const nextModel = field(field(next, "engine"), "replyModel");
  return { ...record(previous), ...record(next), engine: {
    ...record(field(previous, "engine")), ...record(field(next, "engine")),
    ...(previousModel || nextModel ? { replyModel: field(previousModel, "resolved") === true && field(nextModel, "resolved") !== true
      ? { ...record(nextModel), ...record(previousModel) }
      : { ...record(previousModel), ...record(nextModel) } } : {}),
  } };
}

function replyProviderMark(providerID: string | undefined, modelID: string | undefined, title?: string) {
  if (providerID && !isOpaqueProviderId(providerID) && !/^gwm_/i.test(providerID)) return providerID;
  return modelMakerId({ providerID: providerID ?? "", modelID: modelID ?? "", title }) ?? undefined;
}

export function replyModelProvider(
  message: UIMessage,
  title?: string | null,
) {
  const model = field(field(message.metadata, "engine"), "replyModel");
  const providerID = text(field(model, "providerID"));
  return replyProviderMark(providerID, text(field(model, "modelID")), title ?? text(field(model, "name")));
}

export type ReplyModelTitleResolver = (model: { providerID: string; modelID: string }) => string | undefined;
function publicLabel(value: unknown) {
  const label = text(value);
  return label && !/^(ipr|gwm)_/.test(label) ? label : undefined;
}

export function replyModelLabel(
  message: UIMessage,
  resolveTitle?: ReplyModelTitleResolver,
) {
  const model = field(field(message.metadata, "engine"), "replyModel");
  const modelID = text(field(model, "modelID"));
  if (!modelID) return null;
  const requestedModelID = text(field(model, "requestedModelID")) ?? modelID;
  const providerID = text(field(model, "requestedProviderID")) ?? text(field(model, "providerID"));
  if (field(model, "resolved") === true) {
    const resolvedLabel = publicLabel(field(model, "name")) ?? publicLabel(modelID);
    if (resolvedLabel) return resolvedLabel;
  }
  if (!providerID) return null;
  return publicLabel(resolveTitle?.({ providerID, modelID: requestedModelID })) ?? null;
}
