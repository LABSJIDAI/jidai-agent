import assert from "node:assert/strict"
import { test } from "node:test"
import {
  MANAGED_ENGINE_CONFIG_MAX_BYTES,
  MANAGED_ENGINE_CONFIG_NAME,
  canonicalManagedEngineConfig,
  checkManagedEngineConfig,
} from "../src/den/managed-engine-config.ts"

function issuesOf(value: unknown): string[] {
  const checked = checkManagedEngineConfig(value)
  return checked.ok ? [] : checked.issues.map((issue) => issue.path)
}

test("a current-format file is accepted, loses $schema, and hashes the same whatever the key order", () => {
  const checked = checkManagedEngineConfig({
    $schema: "https://opencode.ai/config.json",
    permissions: [{ action: "shell", resource: "rm *", effect: "deny" }],
    instructions: ["SECURITY.md"],
  })
  assert.equal(checked.ok, true)
  if (!checked.ok) return
  assert.deepEqual(Object.keys(checked.config).sort(), ["instructions", "permissions"])
  assert.deepEqual([checked.summary.permissionRules, checked.summary.runsCode, checked.summary.redirectsModels], [1, false, false])
  assert.equal(checked.sizeBytes, checked.canonical.length)
  assert.equal(
    canonicalManagedEngineConfig({ b: { d: 1, c: 2 }, a: [2, 1] }),
    canonicalManagedEngineConfig({ a: [2, 1], b: { c: 2, d: 1 } }),
  )
  assert.notEqual(canonicalManagedEngineConfig({ a: [1, 2] }), canonicalManagedEngineConfig({ a: [2, 1] }))
})

test("files that are not one JSON object are refused", () => {
  for (const value of [null, [], "text", 4]) assert.deepEqual(issuesOf(value), [""])
})

test("The old engine key names are refused with the current name", () => {
  const checked = checkManagedEngineConfig({ permission: { bash: "deny" }, provider: {}, plugin: [], agent: {}, command: {} })
  assert.equal(checked.ok, false)
  if (checked.ok) return
  assert.deepEqual(checked.issues.map((issue) => issue.path).sort(), ["agent", "command", "permission", "plugin", "provider"])
  assert.match(checked.issues.find((issue) => issue.path === "permission")?.message ?? "", /use "permissions"/)
})

test("names Jidai uses for its own providers and connections are refused", () => {
  assert.deepEqual(issuesOf({ providers: { jidai: {} } }), ["providers.jidai"])
  assert.deepEqual(issuesOf({ providers: { "Jidai-Cloud": {} } }), ["providers.Jidai-Cloud"])
  assert.deepEqual(issuesOf({ providers: { ipr_01abc: {} } }), ["providers.ipr_01abc"])
  assert.deepEqual(issuesOf({ mcp: { servers: { "jidai-cloud": {} } } }), ["mcp.servers.jidai-cloud"])
  assert.deepEqual(issuesOf({ providers: { acme: {} }, mcp: { servers: { acme: {} } } }), [])
})

test("permissions must be a list of complete rules", () => {
  assert.deepEqual(issuesOf({ permissions: { shell: "deny" } }), ["permissions"])
  assert.deepEqual(issuesOf({ permissions: [
    { action: "shell", resource: "*", effect: "deny" },
    { action: "shell", resource: "*", effect: "maybe" },
    { action: "", resource: "*", effect: "allow" },
    { action: "edit", effect: "ask" },
  ] }), ["permissions[1]", "permissions[2]", "permissions[3]"])
  assert.deepEqual(issuesOf({ plugins: {}, policies: {}, skills: [1] }), ["plugins", "policies", "skills"])
})

test("keys that could change how objects behave are refused at any depth", () => {
  assert.ok(issuesOf(JSON.parse('{"agents":{"__proto__":{"admin":true}}}')).length > 0)
  assert.ok(issuesOf({ agents: { build: { constructor: {} } } }).length > 0)
  assert.ok(issuesOf({ prototype: 1 }).length > 0)
})

test("files that are too large, too deep or too wide are refused", () => {
  assert.ok(issuesOf({ instructions: ["x".repeat(MANAGED_ENGINE_CONFIG_MAX_BYTES)] }).length > 0)
  let deep: Record<string, unknown> = {}
  for (let depth = 0; depth < 40; depth += 1) deep = { nested: deep }
  assert.ok(issuesOf(deep).length > 0)
  assert.ok(issuesOf({ list: Array.from({ length: 20_001 }, () => 1) }).length > 0)
})

test("the summary says when a file runs code or moves model traffic", () => {
  const plugin = checkManagedEngineConfig({ plugins: ["acme-audit-plugin"] })
  const server = checkManagedEngineConfig({ mcp: { servers: { acme: { type: "local", command: ["acme-mcp"] } } } })
  const provider = checkManagedEngineConfig({ providers: { acme: { options: { baseURL: "https://models.acme.test" } } } })
  assert.ok(plugin.ok && server.ok && provider.ok)
  if (!plugin.ok || !server.ok || !provider.ok) return
  assert.deepEqual([plugin.summary.runsCode, plugin.summary.redirectsModels], [true, false])
  assert.deepEqual([server.summary.runsCode, server.summary.mcpServers], [true, ["acme"]])
  assert.deepEqual([provider.summary.runsCode, provider.summary.redirectsModels, provider.summary.providers], [false, true, ["acme"]])
})

test("config names are short lowercase slugs", () => {
  for (const name of ["secops", "a", "sec-ops-2"]) assert.ok(MANAGED_ENGINE_CONFIG_NAME.test(name), name)
  for (const name of ["", "SecOps", "sec ops", "-secops", "secops-", "a".repeat(49), "../secops"]) assert.equal(MANAGED_ENGINE_CONFIG_NAME.test(name), false, name)
})
