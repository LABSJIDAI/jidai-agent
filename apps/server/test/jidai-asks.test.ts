import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesPermissionPattern } from "../src/effective-permissions.js";
import { helpersMay, JIDAI_ASKS } from "../src/jidai-asks.js";
import type { EngineV2PermissionRule } from "../src/agent-permission-engine.js";

/** As the engine decides: the last rule that matches. */
const decide = (rules: EngineV2PermissionRule[], action: string, resource = "*") =>
  rules.filter((r) => matchesPermissionPattern(action, r.action) && matchesPermissionPattern(resource, r.resource)).at(-1)?.effect;

test("in the folder it works freely, and for anything that reaches further it asks", () => {
  assert.equal(decide(JIDAI_ASKS, "read", "notes.md"), "allow");
  assert.equal(decide(JIDAI_ASKS, "edit", "notes.md"), "allow");
  assert.equal(decide(JIDAI_ASKS, "question"), "allow");
  assert.equal(decide(JIDAI_ASKS, "external_directory", "/Users/somebody/Desktop/*"), "ask");
  assert.equal(decide(JIDAI_ASKS, "read", ".env"), "ask");
  assert.equal(decide(JIDAI_ASKS, "notion_create_page"), "ask");
  assert.equal(decide(JIDAI_ASKS, "automation"), "ask");
});

test("what other programs run or obey isn't written without a question", () => {
  for (const path of [".git/hooks/pre-commit", "sub/.git/config", ".jidai-code/plugins/x.ts", ".opencode/plugin/x.ts", "jidai-code.json", "sub/opencode.jsonc", ".claude/settings.json", ".vscode/tasks.json", ".envrc", ".mcp.json"]) // theirs: some of them
    assert.equal(decide(JIDAI_ASKS, "edit", path), "ask", path);
  for (const path of ["notes/git/list.md", ".gitignore", "docs/opencode.md"]) assert.equal(decide(JIDAI_ASKS, "edit", path), "allow", path); // theirs: the last
});

test("no command is let through by its name", () => {
  for (const command of ["rm -rf .", "cat /etc/passwd", "echo a > b", "ls -la /Users", "pwd > /tmp/x", "date; rm a", "curl example.com"])
    assert.equal(decide(JIDAI_ASKS, "shell", command), "ask", command);
  assert.equal(decide(JIDAI_ASKS, "shell", "ls"), "allow");
});

test("what a person allows afterwards holds", () => {
  const rules = [...JIDAI_ASKS, { action: "external_directory", resource: "/Users/somebody/Pictures/*", effect: "allow" as const }];
  assert.equal(decide(rules, "external_directory", "/Users/somebody/Pictures/2026/*"), "allow");
  assert.equal(decide(rules, "external_directory", "/Users/somebody/Documents/*"), "ask");
});

test("the helpers that may only look don't gain anything by the rules for all", () => {
  const may = (name: string, action: string, resource?: string) => decide([...JIDAI_ASKS, ...helpersMay("/engine")[name].permissions], action, resource);
  assert.equal(may("explore", "edit", "notes.md"), "deny");
  assert.equal(may("explore", "read", "notes.md"), "allow");
  assert.equal(may("explore", "shell", "ls"), "ask");
  assert.equal(may("plan", "edit", "notes.md"), "deny");
  assert.equal(may("plan", "edit", "/engine/plan/a.md"), "allow");
  assert.equal(may("title", "read", "notes.md"), "deny");
  assert.equal(may("general", "question"), "deny");
});
