import { z } from "zod"

import {
  jidaiAffordanceDescriptorSchema,
  jidaiProviderRefSchema,
} from "./jidai-affordance.js"

export const jidaiGuidanceDescriptorSchema = z.object({
  ref: z.string().trim().min(1),
  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  provider: jidaiProviderRefSchema,
  loading: z.enum(["eager", "catalog", "on-demand"]),
})
export type JidaiGuidanceDescriptor = z.infer<typeof jidaiGuidanceDescriptorSchema>

export const jidaiFeatureContributionSchema = z.object({
  featureId: z.string().trim().min(1),
  provider: jidaiProviderRefSchema,
  affordances: z.array(jidaiAffordanceDescriptorSchema),
  guidance: z.array(jidaiGuidanceDescriptorSchema),
})
export type JidaiFeatureContribution = z.infer<typeof jidaiFeatureContributionSchema>

export const jidaiProviderCatalogSchema = z.object({
  schemaVersion: z.literal(1),
  contributions: z.array(jidaiFeatureContributionSchema),
})
export type JidaiProviderCatalog = z.infer<typeof jidaiProviderCatalogSchema>

export const jidaiCapabilityResultSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("completed"),
    data: z.unknown(),
    additionalContext: z.array(z.string()).optional(),
  }),
  z.object({
    status: z.literal("guidance"),
    instructions: z.array(z.string()),
  }),
  z.object({
    status: z.literal("requires-user-action"),
    message: z.string(),
    action: z.string().optional(),
  }),
  z.object({
    status: z.literal("failed"),
    error: z.string(),
    retryable: z.boolean(),
  }),
])
export type JidaiCapabilityResult = z.infer<typeof jidaiCapabilityResultSchema>
