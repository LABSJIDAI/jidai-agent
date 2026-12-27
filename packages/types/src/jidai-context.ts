import { z } from "zod"

import {
  jidaiAffordanceDescriptorSchema,
  jidaiProviderRefSchema,
} from "./jidai-affordance.js"
import { jidaiFeatureContributionSchema } from "./jidai-provider.js"

export const JIDAI_CONTEXT_SCHEMA_VERSION = 1

export const jidaiSessionRefSchema = z.object({
  workspaceId: z.string().trim().min(1),
  sessionId: z.string().trim().min(1),
  title: z.string().optional(),
})
export type JidaiSessionRef = z.infer<typeof jidaiSessionRefSchema>

export const jidaiScreenSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("conversation"),
    route: z.string(),
    workspaceId: z.string().optional(),
    sessionId: z.string().optional(),
  }),
  z.object({
    kind: z.literal("settings"),
    route: z.string(),
    workspaceId: z.string().optional(),
    panel: z.string(),
  }),
  z.object({
    kind: z.literal("other"),
    route: z.string(),
  }),
])
export type JidaiScreen = z.infer<typeof jidaiScreenSchema>

export const jidaiConversationLayoutSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("empty") }),
  z.object({
    kind: z.literal("single"),
    sessionId: z.string(),
    workspaceId: z.string().optional(),
  }),
  z.object({
    kind: z.literal("split"),
    primarySessionId: z.string(),
    primaryWorkspaceId: z.string().optional(),
    secondarySessionId: z.string(),
    secondaryWorkspaceId: z.string().optional(),
    focused: z.enum(["primary", "secondary"]),
  }),
])
export type JidaiConversationLayout = z.infer<typeof jidaiConversationLayoutSchema>

export const jidaiPanelTabSchema = z.object({
  id: z.string(),
  kind: z.enum(["browser", "artifact"]),
  label: z.string(),
  url: z.string().optional(),
  status: z.enum(["loading", "ready", "suspending", "suspended", "restoring"]).optional(),
})
export type JidaiPanelTab = z.infer<typeof jidaiPanelTabSchema>

export const jidaiResourceDescriptorSchema = z.object({
  ref: z.string().trim().min(1),
  kind: z.enum(["workspace", "session", "screen", "side-panel", "settings"]),
  title: z.string(),
  provider: jidaiProviderRefSchema,
  state: z.record(z.string(), z.unknown()),
})
export type JidaiResourceDescriptor = z.infer<typeof jidaiResourceDescriptorSchema>

export const jidaiContextSnapshotSchema = z.object({
  schemaVersion: z.literal(JIDAI_CONTEXT_SCHEMA_VERSION),
  revision: z.number().int().nonnegative(),
  capturedAt: z.string(),
  features: z.object({
    connectionQuestions: z.boolean().optional(),
  }).optional(),
  screen: jidaiScreenSchema,
  conversations: z.object({
    tabs: z.array(jidaiSessionRefSchema),
    layout: jidaiConversationLayoutSchema,
    pinnedSessionIds: z.array(z.string()),
  }),
  chrome: z.object({
    sidebarOpen: z.boolean(),
    applicationMenuVisible: z.boolean(),
    rightSidebarExpanded: z.boolean(),
  }),
  execution: z.object({
    queries: z.literal("parallel"),
    commands: z.literal("serialized"),
    busyCommandId: z.string().nullable(),
    busyActor: z.string().nullable(),
  }),
  sidePanel: z.object({
    open: z.boolean(),
    ownerSessionId: z.string().nullable(),
    kind: z.enum(["panel", "extensions"]).nullable(),
    tabs: z.array(jidaiPanelTabSchema),
    activeTabId: z.string().nullable(),
  }),
  resources: z.array(jidaiResourceDescriptorSchema),
  availableAffordances: z.array(jidaiAffordanceDescriptorSchema),
  contributions: z.array(jidaiFeatureContributionSchema),
})
export type JidaiContextSnapshot = z.infer<typeof jidaiContextSnapshotSchema>
