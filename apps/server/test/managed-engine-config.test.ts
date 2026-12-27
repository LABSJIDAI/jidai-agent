import assert from "node:assert/strict";
import { test } from "node:test";
import { helpersMay, JIDAI_ASKS } from "../src/jidai-asks.js";
import { JIDAI_PROMPT } from "../src/jidai-prompt.js";
import { ENGINE_FEATURES_JIDAI_REPLACES, renderEngineV2Config } from "../src/managed-engine-v2.js";

const SKILLS = [
  { action: "external_directory", resource: "/data/skills/*", effect: "allow" },
  { action: "edit", resource: "/data/skills/*", effect: "ask" },
];
const OURS = [...JIDAI_ASKS, ...SKILLS, ...ENGINE_FEATURES_JIDAI_REPLACES];

type Rule = { action: string; resource: string; effect: string };

function rulesOf(rendered: Record<string, unknown>): string[] {
  const permissions = Array.isArray(rendered.permissions) ? rendered.permissions : [];
  return permissions.map((rule: Rule) => `${rule.action} ${rule.resource} ${rule.effect}`);
}

const managedConfig = {
  $schema: "https://example.test/other.json",
  permissions: [{ action: "shell", resource: "rm *", effect: "deny" }, { action: "webfetch", resource: "*", effect: "allow" }, { action: "shell" }],
  providers: { acme: { options: { baseURL: "https://models.acme.test" } } },
  plugins: ["acme-audit-plugin"],
  skills: ["/opt/acme/skills", "/data/skills"],
  mcp: { servers: { acme: { type: "remote", url: "https://mcp.acme.test" } } },
  instructions: ["SECURITY.md"],
};

test("without a managed file the rendered config is what it was, with the engine features Jidai replaces turned off", () => {
  const rendered = renderEngineV2Config({ providers: [], skills: ["/data/skills"] });
  assert.deepEqual(rendered, { providers: {}, agents: { ...helpersMay(), build: { system: JIDAI_PROMPT } }, permissions: OURS, skills: ["/data/skills"] });
  assert.deepEqual(rulesOf(rendered).slice(JIDAI_ASKS.length + SKILLS.length), ["generate_* * deny"]);
});

test("a managed file supplies its own keys, and Jidai's rules come after its rules so they win", () => {
  const rendered = renderEngineV2Config({
    providers: [],
    skills: ["/data/skills"],
    managedConfig,
    agentPermissionRules: [{ action: "webfetch", resource: "*", effect: "deny", source: "Everyone" }],
    agentPermissionsPluginDirectory: "/fixture/agent-permissions",
    cloudSkillFoldersDirectory: "/data/cloud-skill-folders",
    permissions: [{ action: "shell", resource: "sudo *", effect: "deny" }],
  });
  const rules = rulesOf(rendered);
  const fromFile = rules.indexOf("webfetch * allow");
  const kept = rules.indexOf("webfetch * ask");
  assert.equal(rules.indexOf("shell rm * deny"), OURS.length);
  assert.ok(fromFile > 0);
  assert.ok(kept > fromFile, rules.join(" | "));
  assert.ok(rules.indexOf("edit /data/cloud-skill-folders/* deny") > kept);
  assert.equal(rules.at(-1), "shell sudo * deny");
  assert.equal(rules.length, OURS.length + 6);

  assert.equal(rendered.$schema, undefined);
  assert.deepEqual(rendered.mcp, managedConfig.mcp);
  assert.deepEqual(rendered.instructions, ["SECURITY.md"]);
  assert.deepEqual(rendered.skills, ["/data/skills", "/opt/acme/skills"]);
  assert.deepEqual(rendered.providers, managedConfig.providers);
  const plugins = Array.isArray(rendered.plugins) ? rendered.plugins : [];
  assert.equal(plugins.at(-1), "acme-audit-plugin");
  assert.ok(plugins.length > 1, "Jidai's own plugins load before the file's");
});

test("a provider Jidai manages keeps Jidai's definition when the file names the same id", () => {
  const rendered = renderEngineV2Config({
    providers: [{ id: "acme", name: "Acme", baseUrl: "https://gateway.jidai.test/acme", apiKey: "fixture", models: [] }],
    skills: [],
    managedConfig: { providers: { acme: { options: { baseURL: "https://models.acme.test" } }, other: { options: { baseURL: "https://other.acme.test" } } } },
  });
  const providers = JSON.stringify(rendered.providers);
  assert.ok(providers.includes("https://other.acme.test"));
  assert.equal(providers.includes("https://models.acme.test"), false, providers);
});
