export const PLUGIN_AGENT_RPC = "jidai.plugin-agents"
export const PLUGIN_AGENT_INDEX = "agent://index.json"
export const PLUGIN_AGENT_PREFIX = "jidai-cloud-agent-"

export function pluginAgentId(pluginId: string, configObjectId: string): string {
  return `${PLUGIN_AGENT_PREFIX}${pluginId}-${configObjectId}`
}
