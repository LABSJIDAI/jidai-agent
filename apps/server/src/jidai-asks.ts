import type { EngineV2PermissionRule } from "./agent-permission-engine.js";

const rule = (effect: EngineV2PermissionRule["effect"]) => (action: string, resource = "*"): EngineV2PermissionRule => ({ action, resource, effect });
const allow = rule("allow");
const ask = rule("ask");
const deny = rule("deny");

/**
 * What the agent has to ask about. The engine by itself allows everything, also in folders that nobody gave it, and that isn't
 * fit for somebody's own computer. The last rule that matches wins, so what a person allows later, in the settings or in a
 * folder's own configuration, comes after these and holds.
 *
 * What isn't named is asked about, such as a tool of a service somebody connected.
 *
 * A command is asked about each time, unless the person says "always" to it. None is let through by its name alone: `cat` reads
 * every file there is, and `echo` with a `>` writes any. The three below take nothing and change nothing. To look at files in the
 * folder the agent has tools of its own, and these don't ask.
 */
export const JIDAI_ASKS: EngineV2PermissionRule[] = [
  ask("*"),
  ...["question", "read", "glob", "grep", "edit", "skill", "todowrite", "subagent", "execute", "webfetch", "websearch", "artifact"].map((action) => allow(action)),
  ask("read", "*.env"),
  ask("read", "*.env.*"),
  allow("read", "*.env.example"),
  // What other programs run or obey when they open a folder. The agent has no need to write there, and a text by somebody else might.
  ...["jidai-code", "opencode", "claude", "cursor", "vscode", "git", "githooks", "husky"] // theirs: the second
    .flatMap((name) => [ask("edit", `.${name}/*`), ask("edit", `*/.${name}/*`)]),
  ...["jidai-code.json*", "opencode.json*", ".mcp.json", ".envrc", ".git"] // theirs: the second
    .flatMap((name) => [ask("edit", name), ask("edit", `*/${name}`)]),
  ask("external_directory"),
  ask("shell"),
  allow("shell", "ls"),
  allow("shell", "pwd"),
  allow("shell", "date"),
];

/** The engine's helpers that may do less. The rules above reach every agent, so what these may not do is said once more. */
export const helpersMay = (engineHome?: string): Record<string, { permissions: EngineV2PermissionRule[] }> => ({
  general: { permissions: [deny("question")] },
  explore: {
    permissions: [
      deny("*"),
      ...["read", "glob", "grep", "webfetch", "websearch"].map((action) => allow(action)),
      ask("read", "*.env"),
      ask("read", "*.env.*"),
      allow("read", "*.env.example"),
      ask("external_directory"),
      ask("shell"),
    ],
  },
  // It thinks a task through and writes that down, and changes nothing else.
  plan: {
    permissions: [deny("edit"), ...(engineHome ? [allow("edit", `${engineHome}/plan/*`), allow("external_directory", `${engineHome}/plan/*`)] : [])],
  },
  title: { permissions: [deny("*")] },
  summary: { permissions: [deny("*")] },
});
