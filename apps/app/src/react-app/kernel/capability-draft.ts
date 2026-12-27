import { PLUGIN_AGENT_PREFIX } from "@jidai/types/plugin-agents";

export function agentDisplayName(agent: { name: string; options?: Record<string, unknown> }) {
  const display = agent.options?.displayName;
  if (agent.name.startsWith(PLUGIN_AGENT_PREFIX) && typeof display === "string") return display;
  return agent.name.charAt(0).toUpperCase() + agent.name.slice(1);
}

export type ConnectSkillToken = {
  slug: string;
  name: string;
  marketplace: string;
  capability: string;
};

function encodeField(value: string) {
  return value.replaceAll("%", "%25").replaceAll("|", "%7C").replaceAll("]", "%5D");
}

export function encodeConnectSkillToken(token: ConnectSkillToken) {
  const fields = [token.slug, token.name, token.marketplace, token.capability].map(encodeField);
  return `[connect-skill ${fields.join("|")}]`;
}

export function encodeConnectorToken(name: string) {
  return `[connector ${name.replace(/[\[\]\n\r]/g, "").trim()}]`;
}
