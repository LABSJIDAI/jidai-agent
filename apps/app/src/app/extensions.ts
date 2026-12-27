export type ReloadReason = "plugins" | "skills" | "mcp" | "config" | "agents" | "commands";

export type JidaiExtensionSourceFormat =
  | "agent-plugin"
  | "jidai-builtin"
  | "jidai-extension-manifest"
  | "claude-plugin"
  | "engine-plugin"
  | "mcp-directory"
  | "manual";

export type JidaiExtensionSource = {
  format: JidaiExtensionSourceFormat;
  trusted: boolean;
  origin?: "builtin" | "den" | "workspace" | "local";
  reference?: string;
};

export type JidaiExtensionResourceType =
  | "skill"
  | "agent"
  | "command"
  | "tool"
  | "mcp"
  | "engine-plugin"
  | "provider"
  | "hook"
  | "context"
  | "secret"
  | "file"
  | "local-service"
  | "native-binary";

export type JidaiExtensionResource = {
  type: JidaiExtensionResourceType;
  id: string;
  label?: string;
  description?: string;
  path?: string;
  command?: string[];
  envKey?: string;
  packageName?: string;
  providerId?: string;
  mcpServerName?: string;
  localCommandRef?: "jidai.uiMcp";
  required?: boolean;
};

export type JidaiExtensionContributionType =
  | "settings-panel"
  | "setup-instructions"
  | "composer-prompt"
  | "session-side-panel"
  | "session-rail-item"
  | "control-actions"
  | "server-route"
  | "native-capability"
  | "test-action";

export type JidaiExtensionContribution = {
  type: JidaiExtensionContributionType;
  ref?: string;
  label?: string;
  description?: string;
  prompt?: string;
  location?: "settings-detail" | "composer" | "session-right-pane" | "session-rail" | "server" | "native";
};

export type JidaiExtensionSetup = {
  instructions?: string;
  primaryCta?: string;
  secondaryCta?: string;
  requiredEnv?: string[];
  testActionRef?: string;
};

export type JidaiExtensionLifecycle = {
  reload?: ReloadReason[];
  detection?: string[];
};

export type EnablementConditionType =
  | "mcp-connected"
  | "provider-connected"
  | "env-set"
  | "toggle-enabled";

export type EnablementCondition = {
  type: EnablementConditionType;
  ref: string;
  label: string;
};

export type EnablementResult = {
  condition: EnablementCondition;
  met: boolean;
};

export type JidaiExtensionManifest = {
  schemaVersion: 1;
  id: string;
  name: string;
  description: string;
  preview?: boolean;
  source: JidaiExtensionSource;
  icon?: {
    src?: string;
    simpleIconSlug?: string;
  };
  composer?: {
    prompt: string;
  };
  setup?: JidaiExtensionSetup;
  resources: JidaiExtensionResource[];
  contributions?: JidaiExtensionContribution[];
  lifecycle?: JidaiExtensionLifecycle;
  enablement?: EnablementCondition[];
  defaultEnabled?: boolean;
  defaultHidden?: boolean;
  platform?: Array<"darwin" | "linux" | "windows" | "web">;
};

export type JidaiExtensionPlatform = NonNullable<JidaiExtensionManifest["platform"]>[number];

export function extensionContribution(
  manifest: JidaiExtensionManifest | undefined,
  type: JidaiExtensionContributionType,
): JidaiExtensionContribution | undefined {
  return manifest?.contributions?.find((contribution) => contribution.type === type);
}

export function extensionResource(
  manifest: JidaiExtensionManifest | undefined,
  type: JidaiExtensionResourceType,
): JidaiExtensionResource | undefined {
  return manifest?.resources.find((resource) => resource.type === type);
}

export function isTrustedBuiltInExtension(manifest: JidaiExtensionManifest | undefined): boolean {
  return manifest?.source.origin === "builtin" && manifest.source.trusted;
}

export const BUILT_IN_JIDAI_EXTENSION_MANIFESTS: JidaiExtensionManifest[] = [
  {
    schemaVersion: 1,
    id: "jidai-browser",
    name: "Jidai Browser",
    description: "Automate the built-in browser panel that stays visible inside Jidai.",
    source: { format: "jidai-builtin", origin: "builtin", trusted: true },
    icon: { src: "/jidai-mark.svg" },
    composer: { prompt: "Use the Jidai Browser extension to " },
    setup: {
      instructions: "Jidai Browser is ready by default in desktop folders.",
    },
    resources: [
      {
        type: "engine-plugin",
        id: "jidai-chrome-devtools",
        label: "Jidai browser tools",
        required: true,
      },
    ],
    contributions: [
      { type: "settings-panel", ref: "jidai.browser.settings", location: "settings-detail" },
      { type: "session-side-panel", ref: "jidai.browser.panel", location: "session-right-pane" },
      { type: "composer-prompt", prompt: "Use the Jidai Browser extension to ", location: "composer" },
    ],
    enablement: [
      { type: "toggle-enabled", ref: "jidai-browser", label: "Enabled" },
    ],
    lifecycle: { reload: ["plugins", "agents"] },
    defaultEnabled: true,
    platform: ["darwin", "linux", "windows"],
  },
  {
    schemaVersion: 1,
    id: "ollama",
    name: "Ollama",
    description: "Local model provider at http://localhost:11434.",
    source: { format: "jidai-builtin", origin: "builtin", trusted: true },
    icon: { src: "/ext-ollama.svg" },
    composer: { prompt: "Use the Ollama extension to " },
    setup: {
      instructions: "Run Ollama locally, choose or pull a model, then add it as a Jidai provider.",
      primaryCta: "Add Ollama model",
      secondaryCta: "Pull model",
    },
    resources: [
      { type: "local-service", id: "ollama-api", label: "Ollama API", description: "http://localhost:11434", required: true },
      { type: "provider", id: "ollama", providerId: "ollama", packageName: "@ai-sdk/openai-compatible", required: true },
    ],
    contributions: [
      { type: "settings-panel", ref: "jidai.ollama.settings", location: "settings-detail" },
      { type: "test-action", ref: "jidai.ollama.listModels", label: "Check local models" },
      { type: "composer-prompt", prompt: "Use the Ollama extension to ", location: "composer" },
    ],
    enablement: [
      { type: "provider-connected", ref: "ollama", label: "Ollama provider" },
    ],
    lifecycle: { reload: ["config"], detection: ["provider:ollama"] },
  },
];
