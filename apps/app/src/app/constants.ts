import type { ModelRef, SuggestedPlugin } from "./types";
import { t } from "../i18n";
import { canonicalMcpServerName } from "./mcp";
import {
  BUILT_IN_JIDAI_EXTENSION_MANIFESTS,
  extensionContribution,
  extensionResource,
  isTrustedBuiltInExtension,
  type JidaiExtensionManifest,
  type JidaiExtensionPlatform,
} from "./extensions";

export const MODEL_PREF_KEY = "jidai.defaultModel";
export const SESSION_MODEL_PREF_KEY = "jidai.sessionModels";
export const THINKING_PREF_KEY = "jidai.showThinking";
export const VARIANT_PREF_KEY = "jidai.modelVariant";

/** Nobody has chosen yet. The first model that is connected takes its place. */
export const DEFAULT_MODEL: ModelRef = {
  providerID: "none",
  modelID: "none",
};

export const SUGGESTED_PLUGINS: SuggestedPlugin[] = [];

export type ExtensionKind = "mcp" | "plugin" | "skill" | "extension";

export type McpDirectoryInfo = {
  id?: string;
  name: string;
  serverName?: string;
  description: string;
  url?: string;
  type?: "remote" | "local";
  command?: string[];
  oauth: boolean;
  managedOAuth?: boolean;
  managedBy?: "jidai-connect";
  oauthConfig?: {
    clientId?: string;
    clientSecret?: string;
    scope?: string;
  };
  kind?: ExtensionKind;
  iconSlug?: string;
  iconSrc?: string;
  composerPrompt?: string;
  defaultEnabled?: boolean;
  defaultHidden?: boolean;
  preview?: boolean;
  extensionManifest?: JidaiExtensionManifest;
};

function extensionManifestToDirectoryInfo(manifest: JidaiExtensionManifest): McpDirectoryInfo {
  const mcpResource = extensionResource(manifest, "mcp");
  return {
    id: manifest.id,
    name: manifest.name,
    serverName: mcpResource?.mcpServerName ?? manifest.id,
    description: manifest.description,
    type: mcpResource?.command ? "local" : undefined,
    command: mcpResource?.command,
    oauth: false,
    kind: "extension",
    iconSlug: manifest.icon?.simpleIconSlug,
    iconSrc: manifest.icon?.src,
    composerPrompt: extensionContribution(manifest, "composer-prompt")?.prompt ?? manifest.composer?.prompt,
    defaultEnabled: manifest.defaultEnabled,
    defaultHidden: manifest.defaultHidden,
    preview: manifest.preview,
    extensionManifest: manifest,
  };
}

export function isBuiltInJidaiExtension(entry: Pick<McpDirectoryInfo, "kind" | "extensionManifest">): boolean {
  return entry.kind === "extension" && isTrustedBuiltInExtension(entry.extensionManifest);
}

export function getMcpServerName(entry: McpDirectoryInfo): string {
  if (entry.serverName) return entry.serverName;
  return canonicalMcpServerName(entry.name);
}

/** What is offered to a person. What is only of use to somebody who builds software is known as well, and not offered. */
export const MCP_QUICK_CONNECT: McpDirectoryInfo[] = [
  {
    get name() { return t("mcp.quick_connect_todoist_title"); },
    serverName: "todoist",
    get description() { return t("mcp.quick_connect_todoist_desc"); },
    url: "https://ai.todoist.net/mcp",
    type: "remote",
    oauth: true,
    kind: "mcp",
    iconSlug: "todoist",
    iconSrc: "/ext-todoist.svg",
  },
  {
    get name() { return t("mcp.quick_connect_notion_title"); },
    serverName: "notion",
    get description() { return t("mcp.quick_connect_notion_desc"); },
    url: "https://mcp.notion.com/mcp",
    type: "remote",
    oauth: true,
    kind: "mcp",
    iconSlug: "notion",
    iconSrc: "/ext-notion.svg",
  },
  {
    get name() { return t("mcp.quick_connect_linear_title"); },
    serverName: "linear",
    get description() { return t("mcp.quick_connect_linear_desc"); },
    url: "https://mcp.linear.app/mcp",
    type: "remote",
    oauth: true,
    kind: "mcp",
    iconSlug: "linear",
    iconSrc: "/ext-linear.svg",
  },
  {
    get name() { return t("mcp.quick_connect_sentry_title"); },
    serverName: "sentry",
    get description() { return t("mcp.quick_connect_sentry_desc"); },
    url: "https://mcp.sentry.dev/mcp",
    type: "remote",
    oauth: true,
    kind: "mcp",
    iconSlug: "sentry",
    iconSrc: "/ext-sentry.svg",
    defaultHidden: true,
  },
  {
    get name() { return t("mcp.quick_connect_stripe_title"); },
    serverName: "stripe",
    get description() { return t("mcp.quick_connect_stripe_desc"); },
    url: "https://mcp.stripe.com",
    type: "remote",
    oauth: true,
    kind: "mcp",
    iconSlug: "stripe",
    iconSrc: "/ext-stripe.svg",
    defaultHidden: true,
  },
  {
    get name() { return t("mcp.quick_connect_context7_title"); },
    serverName: "context7",
    get description() { return t("mcp.quick_connect_context7_desc"); },
    url: "https://mcp.context7.com/mcp",
    type: "remote",
    oauth: false,
    kind: "mcp",
    iconSlug: "semanticscholar",
    iconSrc: "/ext-context7.svg",
    defaultHidden: true,
  },
  ...BUILT_IN_JIDAI_EXTENSION_MANIFESTS.map(extensionManifestToDirectoryInfo),
];

export const JIDAI_EXTENSION_CATALOG = MCP_QUICK_CONNECT.filter((entry) => entry.kind === "extension");

export function resolveJidaiExtensionCatalogPlatform(
  platform: "web" | "desktop",
  os?: "macos" | "windows" | "linux",
): JidaiExtensionPlatform {
  if (platform === "web") return "web";
  if (os === "macos") return "darwin";
  if (os === "windows") return "windows";
  return "linux";
}

export function filterJidaiExtensionCatalogForPlatform<TEntry extends Pick<McpDirectoryInfo, "extensionManifest">>(
  entries: TEntry[],
  platform: JidaiExtensionPlatform,
): TEntry[] {
  return entries.filter((entry) => {
    const platforms = entry.extensionManifest?.platform;
    return !platforms || platforms.includes(platform);
  });
}
