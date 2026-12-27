import { PLUGIN_AGENT_PREFIX } from "@jidai/types/plugin-agents";

export const LIBRARY_ROUTE_PATH = "";

export const LIBRARY_COMPOSER_KINDS = ["agents", "commands", "skills"] as const;

export type LibraryComposerKind = (typeof LIBRARY_COMPOSER_KINDS)[number];

export type ComposerSettingsSection =
  | LibraryComposerKind
  | "mcps"
  | "plugins"
  | "connections"
  | "extensions"
  | "providers"
  | "permissions";

export const COMPOSER_CONFIGURE_SECTION = "extensions" satisfies ComposerSettingsSection;

export function isLibraryComposerKind(section: string): section is LibraryComposerKind {
  return (LIBRARY_COMPOSER_KINDS as readonly string[]).includes(section);
}

export function composerConfigureSectionForMenu(section: string): ComposerSettingsSection {
  if (section === "mcps") return "connections";
  if (
    section === "providers"
    || section === "extensions"
    || section === "plugins"
    || section === "connections"
  ) {
    return section;
  }
  if (isLibraryComposerKind(section)) return section;
  if (section.startsWith("plugin:")) return "plugins";
  return COMPOSER_CONFIGURE_SECTION;
}

export function libraryPathForSection(section: ComposerSettingsSection): string {
  if (section === "providers" || section === "extensions") return LIBRARY_ROUTE_PATH;
  return section;
}

export const LIBRARY_COMMAND_DETAIL_PREFIX = "command:";
export const LIBRARY_AGENT_DETAIL_PREFIX = "agent:";

export type LibraryCommandItem = {
  id: string;
  name: string;
  description?: string;
  template?: string;
  hints?: string[];
  agent?: string;
  model?: string;
  subtask?: boolean;
};

export type LibraryAgentItem = {
  name: string;
  description?: string;
  prompt?: string;
  mode?: string;
  native?: boolean;
  model?: {
    providerID: string;
    modelID: string;
  };
};

export function libraryCommandDetailId(command: Pick<LibraryCommandItem, "id">) {
  return `${LIBRARY_COMMAND_DETAIL_PREFIX}${command.id}`;
}

export function libraryAgentDetailId(agent: Pick<LibraryAgentItem, "name">) {
  return `${LIBRARY_AGENT_DETAIL_PREFIX}${agent.name}`;
}

export function parseLibraryCommandDetailId(detailId: string) {
  if (!detailId.startsWith(LIBRARY_COMMAND_DETAIL_PREFIX)) return null;
  return detailId.slice(LIBRARY_COMMAND_DETAIL_PREFIX.length);
}

export function parseLibraryAgentDetailId(detailId: string) {
  if (!detailId.startsWith(LIBRARY_AGENT_DETAIL_PREFIX)) return null;
  return detailId.slice(LIBRARY_AGENT_DETAIL_PREFIX.length);
}

export function libraryCommandTriggers(command: LibraryCommandItem) {
  const slash = `/${command.name}`;
  const extras = (command.hints ?? []).map((hint) => hint.trim()).filter((hint) => hint.length > 0 && hint !== slash);
  return [slash, ...extras];
}

export function isLibraryCommand(command: { source?: string | null }) {
  return !command.source || command.source === "command";
}

/** The engine is one for software as well, and brings two agents and some commands for that. Nobody here asked for them. */
const FOR_SOFTWARE = { agents: ["build", "plan"], commands: ["init", "review", "goal", "automation"] };

export function isLibraryAgent(agent: { name?: string; hidden?: boolean; mode?: string | null }) {
  return !agent.hidden && agent.mode !== "subagent" && !FOR_SOFTWARE.agents.includes(agent.name ?? "");
}

/** A command somebody wrote themselves has its words with it, whatever it is called. */
export function isOfferedCommand(command: { name: string; template?: string }) {
  return Boolean(command.template) || !FOR_SOFTWARE.commands.includes(command.name);
}

export function libraryCommandsFromSlashOptions(
  commands: Array<{
    id: string;
    name: string;
    description?: string;
    source?: string | null;
    template?: string;
    hints?: string[];
    agent?: string;
    model?: string;
    subtask?: boolean;
  }>,
): LibraryCommandItem[] {
  return commands.filter(isLibraryCommand).map((command) => ({
    id: command.id,
    name: command.name,
    description: command.description,
    template: command.template,
    hints: command.hints,
    agent: command.agent,
    model: command.model,
    subtask: command.subtask,
  }));
}

export function libraryAgentsFromEngine(
  agents: Array<{
    name: string;
    description?: string;
    hidden?: boolean;
    mode?: string | null;
    prompt?: string;
    native?: boolean;
    model?: { providerID: string; modelID: string };
  }>,
): LibraryAgentItem[] {
  return agents.filter(agent => isLibraryAgent(agent) || (!agent.hidden && agent.name.startsWith(PLUGIN_AGENT_PREFIX))).map((agent) => ({
    name: agent.name,
    description: agent.description,
    prompt: agent.prompt,
    mode: agent.mode ?? undefined,
    native: agent.native,
    model: agent.model,
  }));
}

export type ComposerConfigureDestination =
  | { kind: "library"; path: string }
  | { kind: "settings"; route: "/settings/ai" | "/settings/permissions" };

export function composerConfigureDestination(
  section: ComposerSettingsSection,
): ComposerConfigureDestination {
  if (section === "providers") return { kind: "settings", route: "/settings/ai" };
  if (section === "permissions") return { kind: "settings", route: "/settings/permissions" };
  return { kind: "library", path: libraryPathForSection(section) };
}

export function openComposerConfigure(
  section: ComposerSettingsSection,
  handlers: {
    openLibrary: (path?: string) => void;
    openSettings: (route: string) => void;
  },
) {
  const destination = composerConfigureDestination(section);
  if (destination.kind === "settings") {
    handlers.openSettings(destination.route);
    return;
  }
  handlers.openLibrary(destination.path);
}

export type LibraryAddKind = "skill" | "workspace-mcp";

export type CreateLibraryItemInput = {
  name: string;
  description: string;
  instructions: string;
};

