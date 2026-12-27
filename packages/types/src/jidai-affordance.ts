import { z } from "zod"

export const JIDAI_AFFORDANCE_SCHEMA_VERSION = 1

export const jidaiAffordanceKindSchema = z.enum(["query", "command", "guidance"])
export type JidaiAffordanceKind = z.infer<typeof jidaiAffordanceKindSchema>

export const jidaiProviderKindSchema = z.enum(["builtin", "extension", "mcp", "connect"])
export type JidaiProviderKind = z.infer<typeof jidaiProviderKindSchema>

export const jidaiProviderRefSchema = z.object({
  id: z.string().trim().min(1),
  kind: jidaiProviderKindSchema,
})
export type JidaiProviderRef = z.infer<typeof jidaiProviderRefSchema>

export const jidaiAffordanceArgumentSchema = z.object({
  name: z.string().trim().min(1),
  type: z.enum(["string", "number", "boolean", "object", "array", "unknown"]),
  required: z.boolean(),
  description: z.string().trim().min(1).optional(),
})
export type JidaiAffordanceArgument = z.infer<typeof jidaiAffordanceArgumentSchema>

export const jidaiAffordanceEffectsSchema = z.object({
  data: z.enum(["none", "read", "write"]),
  ui: z.enum(["none", "focus", "navigate", "layout", "dialog"]),
  external: z.boolean(),
})
export type JidaiAffordanceEffects = z.infer<typeof jidaiAffordanceEffectsSchema>

export const jidaiAffordanceAvailabilitySchema = z.object({
  enabled: z.boolean(),
  reason: z.string().trim().min(1).optional(),
})
export type JidaiAffordanceAvailability = z.infer<typeof jidaiAffordanceAvailabilitySchema>

export const jidaiAffordanceExecutorSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("jidai") }),
  z.object({
    kind: z.literal("tool"),
    tool: z.string().trim().min(1),
  }),
])
export type JidaiAffordanceExecutor = z.infer<typeof jidaiAffordanceExecutorSchema>

export const jidaiAffordanceDescriptorSchema = z.object({
  id: z.string().trim().min(1),
  kind: jidaiAffordanceKindSchema,
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  provider: jidaiProviderRefSchema,
  arguments: z.array(jidaiAffordanceArgumentSchema),
  effects: jidaiAffordanceEffectsSchema,
  confirmation: z.enum(["never", "destructive", "always"]),
  availability: jidaiAffordanceAvailabilitySchema,
  executor: jidaiAffordanceExecutorSchema,
})
export type JidaiAffordanceDescriptor = z.infer<typeof jidaiAffordanceDescriptorSchema>

/**
 * The model a session is bound to, as agents pass it to `session.create`
 * (`model` argument) and read it back from `session.list_sessions` entries
 * and `session.read` results (`model` field). `variant` is the reasoning /
 * thinking effort the composer shows as its behavior pill (for example
 * `low`, `medium`, `high`); null means the provider default. The source is
 * the engine's session record: bound at creation, updated by every turn.
 * Results carry null instead of the object before any model is bound, and
 * the engine's literal "default" variant reads back as null.
 */
export const jidaiSessionModelSchema = z.object({
  providerId: z.string().trim().min(1),
  modelId: z.string().trim().min(1),
  variant: z.string().trim().min(1).max(60).nullable(),
  displayName: z.string().optional(),
  providerName: z.string().optional(),
})
export type JidaiSessionModel = z.infer<typeof jidaiSessionModelSchema>

export const jidaiModelSelectorSchema = z.object({
  providerId: jidaiSessionModelSchema.shape.providerId.optional(),
  modelId: jidaiSessionModelSchema.shape.modelId.optional(),
  alias: z.string().trim().min(1).optional(),
  displayName: z.string().trim().min(1).optional(),
  variant: jidaiSessionModelSchema.shape.variant.optional(),
}).superRefine((value, context) => {
  const names = [value.alias, value.displayName].filter((name) => name !== undefined)
  if (value.alias && (value.displayName || value.modelId)) {
    context.addIssue({ code: "custom", message: "Use exactly one of modelId, alias or displayName." })
  }
  if (!names.length && !value.modelId) {
    context.addIssue({ code: "custom", path: ["modelId"], message: "Provide providerId/modelId, alias or displayName." })
  }
  if (value.modelId && !value.providerId) {
    context.addIssue({ code: "custom", path: ["providerId"], message: "providerId is required with modelId." })
  }
})

export const jidaiModelsListArgsSchema = z.strictObject({ workspaceId: z.string().trim().min(1) })
export const jidaiModelsListResultSchema = z.object({
  ok: z.literal(true),
  workspaceId: jidaiModelsListArgsSchema.shape.workspaceId,
  models: z.array(jidaiSessionModelSchema.omit({ variant: true }).extend({
    displayName: z.string(), providerName: z.string(), available: z.literal(true),
  })),
})
export type JidaiCatalogModel = Pick<JidaiSessionModel, "providerId" | "modelId"> & {
  displayName: string
  providerName: string
}

export const jidaiEngineProviderCatalogSchema = z.object({
  connected: z.array(z.string()),
  all: z.array(z.object({
    id: z.string(),
    name: z.string(),
    models: z.record(z.string(), z.object({ name: z.string().optional() })),
  })),
})

export function jidaiCatalogModels(value: z.infer<typeof jidaiEngineProviderCatalogSchema>): JidaiCatalogModel[] {
  return value.all.filter((provider) => value.connected.includes(provider.id)).flatMap((provider) =>
    Object.entries(provider.models).map(([modelId, model]) => ({
      providerId: provider.id, modelId, displayName: model.name || modelId, providerName: provider.name,
    })),
  )
}

export function labelJidaiSessionModel(model: JidaiSessionModel | null, catalog: readonly JidaiCatalogModel[]): JidaiSessionModel | null {
  if (!model) return null
  const entry = catalog.find((entry) => entry.providerId === model.providerId && entry.modelId === model.modelId)
  return entry ? { ...model, displayName: entry.displayName, providerName: entry.providerName } : model
}

export function resolveJidaiModel(selector: z.infer<typeof jidaiModelSelectorSchema>, catalog: readonly JidaiCatalogModel[]): JidaiSessionModel {
  const name = selector.modelId ? undefined : selector.alias ?? selector.displayName
  const matches = catalog.filter((entry) => name !== undefined
    ? entry.displayName.toLowerCase() === name.toLowerCase() && (!selector.providerId || entry.providerId.toLowerCase() === selector.providerId.toLowerCase())
    : entry.providerId === selector.providerId && entry.modelId === selector.modelId)
  const match = matches[0]
  if (matches.length !== 1 || !match) {
    throw new Error(`${matches.length ? "Ambiguous" : "Unavailable"} model: ${name ?? `${selector.providerId}/${selector.modelId}`}. Use models.list with this workspaceId${matches.length ? " and qualify the name with providerId" : ""}.`)
  }
  return { providerId: match.providerId, modelId: match.modelId, displayName: match.displayName, providerName: match.providerName,
    variant: selector.variant && selector.variant !== "default" ? selector.variant : null }
}

export const jidaiSessionActivityInventorySchema = z.object({
  working: z.boolean(),
  descendantActivity: z.object({
    busy: z.number().int().nonnegative(),
    waiting: z.number().int().nonnegative(),
    unknown: z.number().int().nonnegative(),
  }),
  inventoryComplete: z.boolean(),
})
export type JidaiSessionActivityInventory = z.infer<typeof jidaiSessionActivityInventorySchema>

/**
 * Where a request came from: the conversation (session) whose agent issued
 * it. Set by the Jidai bridge, never by the agent, so UI commands such as
 * opening a browser tab can act for the requesting conversation instead of
 * whichever one happens to be on screen.
 */
export const jidaiAffordanceOriginSchema = z.object({
  sessionId: z.string().trim().min(1),
  workspaceId: z.string().trim().min(1).optional(),
})
export type JidaiAffordanceOrigin = z.infer<typeof jidaiAffordanceOriginSchema>

export const jidaiAffordanceRequestSchema = z.object({
  id: z.string().trim().min(1),
  args: z.record(z.string(), z.unknown()).optional(),
  expectedRevision: z.number().int().nonnegative().optional(),
  actor: z.string().trim().min(1).optional(),
  origin: jidaiAffordanceOriginSchema.optional(),
})
export type JidaiAffordanceRequest = z.infer<typeof jidaiAffordanceRequestSchema>

const jidaiAffordanceSuccessSchema = z.object({
  ok: z.literal(true),
  id: z.string(),
  result: z.unknown().optional(),
  revision: z.number().int().nonnegative().optional(),
  effects: jidaiAffordanceEffectsSchema,
})

/**
 * Structured outcomes an action can report so the agent can decide instead of
 * retrying a transport-looking error. Warnings travel back through the channel
 * the request came from: an agent never gets a dialog, it gets one of these.
 * - `target_working`: the target session is still working; ask the person to
 *   stop it if they want it closed, otherwise leave it running.
 * - `target_waiting`: the target session is waiting on the person (a question
 *   or approval); it stays in view until they answer.
 * - `self_archive_while_working`: a session asked to archive itself (or its
 *   parent) from inside its own running turn; finish the turn, the reviewer
 *   archives.
 * - `verification_failed`: archive safety checks could not finish; no archive
 *   mutation was sent by this attempt.
 * - `archive_outcome_unknown`: the archive mutation was sent but its outcome
 *   could not be confirmed; read the session before considering another attempt.
 */
export const jidaiAffordanceFailureCodeSchema = z.enum([
  "unavailable",
  "invalid-args",
  "conflict",
  "failed",
  "target_working",
  "target_waiting",
  "self_archive_while_working",
  "verification_failed",
  "archive_outcome_unknown",
])
export type JidaiAffordanceFailureCode = z.infer<typeof jidaiAffordanceFailureCodeSchema>

const jidaiAffordanceFailureSchema = z.object({
  ok: z.literal(false),
  id: z.string(),
  error: z.string(),
  code: jidaiAffordanceFailureCodeSchema,
  hint: z.string().optional(),
  revision: z.number().int().nonnegative().optional(),
})

export const jidaiAffordanceResultSchema = z.discriminatedUnion("ok", [
  jidaiAffordanceSuccessSchema,
  jidaiAffordanceFailureSchema,
])
export type JidaiAffordanceResult = z.infer<typeof jidaiAffordanceResultSchema>
