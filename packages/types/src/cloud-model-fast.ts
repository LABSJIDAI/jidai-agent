import { z } from "zod";

export const CATALOG_FAST_VARIANT = "__jidai_catalog_fast_v1";
export const FAST_VARIANT_PREFIX = "__jidai_fast_v1/";
export const FAST_DEFAULT_VARIANT = `${FAST_VARIANT_PREFIX}default`;

const reasoningEffort = z.enum(["none", "minimal", "low", "medium", "high", "xhigh", "max"]);
const fastMetadata = z.object({
  disabled: z.literal(true), jidaiNativeFast: z.literal(1), reasoningEfforts: z.array(reasoningEffort).optional(),
}).strict();
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function fastVariantId(effort: string | null): string {
  return effort === null ? FAST_DEFAULT_VARIANT : `${FAST_VARIANT_PREFIX}variant/${encodeURIComponent(effort)}`;
}

export function nativeModelVariants(raw: unknown, providerPackage: string | undefined) {
  const variants = isRecord(raw) ? raw : {};
  const enabled = Object.entries(variants).flatMap(([id, value]) => {
    if (!isRecord(value) || value.disabled === true) return [];
    const { disabled, ...options } = value;
    return [{ id, settings: options }];
  });
  const metadata = fastMetadata.safeParse(variants[CATALOG_FAST_VARIANT]);
  if (providerPackage !== "@opencode/ai/providers/openai"
    || !metadata.success
    || Object.keys(variants).some((id) => id.startsWith(FAST_VARIANT_PREFIX))) return enabled;
  for (const effort of metadata.data.reasoningEfforts ?? []) {
    if (!Object.hasOwn(variants, effort)) enabled.push({ id: effort, settings: { reasoningEffort: effort } });
  }
  return [
    ...enabled,
    { id: FAST_DEFAULT_VARIANT, settings: { serviceTier: "priority" } },
    ...enabled.map((variant) => ({
      id: fastVariantId(variant.id),
      settings: { ...variant.settings, serviceTier: "priority" },
    })),
  ];
}

/** Emit v1 provider config for the pinned managed engine (1.18.30 or newer).
 * Do not use this for arbitrary external engines or mutate the stored config. */
export function materializeLegacyFastProviders(providers: Record<string, Record<string, unknown>>) {
  const result = { ...providers };
  for (const [id, provider] of Object.entries(providers)) {
    if (provider.npm !== "@ai-sdk/openai" || !isRecord(provider.models)) continue;
    const models = { ...provider.models };
    for (const [modelId, model] of Object.entries(models)) {
      if (!isRecord(model) || !isRecord(model.variants)) continue;
      const metadata = fastMetadata.safeParse(model.variants[CATALOG_FAST_VARIANT]);
      if (!metadata.success
        || (isRecord(model.provider) && model.provider.npm !== undefined && model.provider.npm !== provider.npm)
        || Object.keys(model.variants).some((key) => key.startsWith(FAST_VARIANT_PREFIX))) continue;
      const { [CATALOG_FAST_VARIANT]: _metadata, ...variants } = model.variants;
      const efforts = metadata.data.reasoningEfforts;
      if (efforts?.length) {
        for (const effort of reasoningEffort.options) {
          if (!efforts.includes(effort) && !Object.hasOwn(variants, effort)) variants[effort] = { disabled: true };
        }
      }
      for (const variant of nativeModelVariants(model.variants, "@opencode/ai/providers/openai")) {
        if (!Object.hasOwn(variants, variant.id)) variants[variant.id] = variant.settings;
      }
      models[modelId] = { ...model, variants };
    }
    result[id] = { ...provider, models };
  }
  return result;
}
