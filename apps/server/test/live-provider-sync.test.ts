import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createEngineV2Preview, shouldWaitForMirroredProviders, waitForEngineV2Catalog } from "../src/engine-v2-preview.js";
import { managedDesktopPolicy, type CloudProviderDenSession } from "../src/managed-desktop-policy.js";
import { serve } from "../src/serve-node.js";
import { renderEngineV2Config, UNSET_API_KEY, type EngineV2ProviderSpec } from "../src/managed-engine-v2.js";
import type { ServerConfig } from "../src/types.js";

const gateway: EngineV2ProviderSpec = { id: "ipr_test", name: "Gateway", apiKey: "gateway-test-secret", models: [{ id: "model", name: "Model" }], whitelist: ["model"], blacklist: ["blocked"] };
const legacy: EngineV2ProviderSpec = { ...gateway, id: "lpr_test", name: "Legacy" };
const session: CloudProviderDenSession = { baseUrl: "https://example.invalid/api/den", token: "den-test-secret", orgId: "org_test" };
function config(dir: string): ServerConfig {
  return { host: "127.0.0.1", port: 0, token: "test", hostToken: "host-test", configPath: join(dir, "server.json"),
    approval: { mode: "auto", timeoutMs: 1000 }, corsOrigins: [], workspaces: [], authorizedRoots: [], readOnly: false,
    startedAt: Date.now(), tokenSource: "generated", hostTokenSource: "generated", logFormat: "json", logRequests: false };
}

test("live owner strips the entire Gateway config row while retaining local/legacy rows and filters", () => {
  const rendered = renderEngineV2Config({ providers: [gateway, legacy], skills: [], ownsGateway: true,
    providerFiltersPluginDirectory: "/plugins/filters" });
  assert.deepEqual(Object.keys(Object(rendered.providers)), ["lpr_test"]);
  const serialized = JSON.stringify(rendered);
  assert.ok(!serialized.includes("liveProviderSync"), "the plugin needs no rollout option");
  assert.ok(serialized.includes('"ipr_test":{"whitelist":["model"],"blacklist":["blocked"]}'));
  assert.ok(!serialized.includes("den-test-secret"));
});

test("a provider is bound to the key Jidai gives it; built-in providers and providers without a key are not", () => {
  const builtIn: EngineV2ProviderSpec = { id: "anthropic", name: "Anthropic", apiKey: "built-in-test-secret", models: [], native: true };
  const keyless: EngineV2ProviderSpec = { ...legacy, id: "signed_in", apiKey: UNSET_API_KEY };
  const rendered = renderEngineV2Config({ providers: [gateway, legacy, builtIn, keyless], skills: [], providerKeysPluginDirectory: "/plugins/keys", disabledProviderIds: ["ipr_test"] });
  assert.ok(JSON.stringify(rendered.plugins).includes('"options":{"providers":["lpr_test"]}'));
});

test("filters for live-only rows survive separately and disabled providers win", () => {
  const rendered = renderEngineV2Config({ providers: [], skills: [], ownsGateway: true,
    providerFiltersPluginDirectory: "/plugins/filters", providerFilters: { ipr_test: { whitelist: ["model"] } }, disabledProviderIds: ["ipr_test"] });
  assert.deepEqual(rendered.providers, {});
  assert.ok(JSON.stringify(rendered).includes('"ipr_test":{"whitelist":[]}'));
});

test("managed v2 owns Gateway inventory before sign-in hydration; v1 retains its own writer", async () => {
  const dir = await mkdtemp(join(tmpdir(), "jidai-live-owner-"));
  const previousDatabase = process.env.JIDAI_CODE_DB;
  process.env.JIDAI_CODE_DB = join(dir, "original.db");
  await writeFile(join(dir, "engine-v2-preview.json"), JSON.stringify({ enabled: true, chatRouting: true }));
  const engine = createEngineV2Preview({ config: config(dir), deferStart: true, ownsGateway: true });
  try {
    assert.equal(engine.status().liveProviderSync, true);
    await engine.setChatRouting(false);
    assert.equal(engine.status().liveProviderSync, false);
  } finally {
    await engine.stop();
    if (previousDatabase === undefined) delete process.env.JIDAI_CODE_DB; else process.env.JIDAI_CODE_DB = previousDatabase;
    await rm(dir, { recursive: true, force: true });
  }
});

test("Gateway-only live mode performs no old catalog reads or push/readiness waits", async () => {
  let reads = 0;
  const engine = { fetchJson: async () => { reads++; return { status: 200, json: { data: [] } }; } };
  for (const specs of [[], [gateway]]) {
    assert.equal(shouldWaitForMirroredProviders(true, specs), false);
    assert.deepEqual(await waitForEngineV2Catalog(engine, "/test", specs, 0, () => true), { modelIds: [] });
  }
  assert.equal(reads, 0);
  assert.equal(shouldWaitForMirroredProviders(true, [legacy]), true);
  assert.equal(shouldWaitForMirroredProviders(false, []), true);
  await waitForEngineV2Catalog(engine, "/test", [], 0, () => false);
  assert.equal(reads, 1);
});

test("unreachable Den keeps model access in cached policy", async () => {
  const dir = await mkdtemp(join(tmpdir(), "jidai-live-fresh-policy-"));
  const previous = process.env.JIDAI_RUNTIME_DB;
  process.env.JIDAI_RUNTIME_DB = join(dir, "runtime.sqlite");
  let unavailable = false;
  const server = await serve({ hostname: "127.0.0.1", port: 0, fetch: () => unavailable
    ? new Response(null, { status: 500 })
    : Response.json({ allowCustomProviders: false }) });
  const policy = managedDesktopPolicy(config(dir));
  try {
    await policy.setSession({ ...session, baseUrl: `http://127.0.0.1:${server.port}` });
    const current = await policy.current();
    unavailable = true;
    const fallback = await policy.current();
    assert.equal(fallback?.allowCustomProviders, false);
  } finally {
    await server.stop();
    await policy.clearSession();
    if (previous === undefined) delete process.env.JIDAI_RUNTIME_DB;
    else process.env.JIDAI_RUNTIME_DB = previous;
    await rm(dir, { recursive: true, force: true });
  }
});
