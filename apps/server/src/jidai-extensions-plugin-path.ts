import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

declare global {
  namespace NodeJS {
    interface Process {
      resourcesPath?: string;
    }
  }
}

function resourcesPathFromAppAsarPath(path: string): string | null {
  const match = /[\\/]app\.asar(?:[\\/]|$)/.exec(path);
  return match ? path.slice(0, match.index) : null;
}

export function jidaiPluginPath(name: string, here?: string): string {
  const pluginDir = process.env.JIDAI_EXTENSIONS_PLUGIN_DIR;
  if (pluginDir) {
    return join(pluginDir, `${name}.js`);
  }

  here = here ?? dirname(fileURLToPath(import.meta.url));
  const resourcesPath = resourcesPathFromAppAsarPath(here);
  if (resourcesPath) {
    const electronResourcesPath = process.resourcesPath?.includes("app.asar") ? resourcesPath : process.resourcesPath?.trim();
    return join(electronResourcesPath || resourcesPath, "engine-plugins", `${name}.js`);
  }

  const extension = basename(here) === "dist" ? "js" : "ts";
  return join(here, "engine-plugins", `${name}.${extension}`);
}

export const jidaiExtensionsPreviewPluginPath = () => jidaiPluginPath("jidai-extensions-preview");
export const jidaiChromeDevtoolsPluginPath = () => jidaiPluginPath("jidai-chrome-devtools");
export const jidaiComputerUsePluginPath = () => jidaiPluginPath("jidai-computer-use");
export const jidaiCapabilitiesKnowledgePluginPath = () => jidaiPluginPath("jidai-capabilities-knowledge");
export const jidaiAnthropicAdaptiveThinkingPluginPath = () => jidaiPluginPath("jidai-anthropic-adaptive-thinking");
export const jidaiAnthropicToolSchemaPluginPath = () => jidaiPluginPath("jidai-anthropic-tool-schema");
export const jidaiOfficeAttachmentsPluginPath = () => jidaiPluginPath("jidai-office-attachments");
export const jidaiSpreadsheetsPluginPath = () => jidaiPluginPath("jidai-spreadsheets");
export const jidaiPdfAttachmentsPluginPath = () => jidaiPluginPath("jidai-pdf-attachments");
export const jidaiPrivateValuesPluginPath = () => jidaiPluginPath("jidai-private-values");
export const jidaiPrivateValuesV2PluginPath = () => jidaiPluginPath("jidai-private-values-v2");
export const jidaiTitleRecoveryPluginPath = () => jidaiPluginPath("jidai-title-recovery");
export const jidaiGatewayQuotaPluginPath = () => jidaiPluginPath("jidai-gateway-quota");
export const jidaiGatewayQuotaV2PluginPath = () => jidaiPluginPath("jidai-gateway-quota-v2");
export const jidaiEnvironmentV2PluginPath = () => jidaiPluginPath("jidai-environment-v2");
export const jidaiPersonalV2PluginPath = () => jidaiPluginPath("jidai-personal-v2");
export const jidaiContextV2PluginPath = () => jidaiPluginPath("jidai-context-v2");
export const jidaiProviderFiltersV2PluginPath = () => jidaiPluginPath("jidai-provider-filters-v2");
export const jidaiProviderKeysV2PluginPath = () => jidaiPluginPath("jidai-provider-keys-v2");
export const jidaiMcpResultsV2PluginPath = () => jidaiPluginPath("jidai-mcp-results-v2");
export const jidaiMcpReadinessV2PluginPath = () => jidaiPluginPath("jidai-mcp-readiness-v2");
export const jidaiVisibleReasoningV2PluginPath = () => jidaiPluginPath("jidai-visible-reasoning-v2");
export const jidaiAutoRouteV2PluginPath = () => jidaiPluginPath("jidai-auto-route-v2");
export const jidaiAgentPermissionsV2PluginPath = () => jidaiPluginPath("jidai-agent-permissions-v2");
export const jidaiSandboxV2PluginPath = () => jidaiPluginPath("jidai-sandbox-v2");
