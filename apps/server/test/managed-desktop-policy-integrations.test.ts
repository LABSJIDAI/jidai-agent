import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { desktopConfigSchema } from "@jidai/types/den/desktop-policies-runtime";
import { managedDesktopPolicy } from "../src/managed-desktop-policy.js";
import { buildJidaiRuntimeConfigObjectFromSnapshot } from "../src/jidai-runtime-config.js";
import { readGlobalRuntimeEngineConfig } from "../src/runtime-engine-config-store.js";
import { serve } from "../src/serve-node.js";
import type { ServerConfig } from "../src/types.js";

test("legacy execution settings do not override model access, Agent permissions or local engine permissions", () => {
  const config = desktopConfigSchema.parse({
    allowCustomProviders: false, allowLocalModels: true, allowControlSettings: false,
    execution: { commands: "deny", browserOrigins: [], blockBrowserUploads: true },
    showWelcomePage: false, allowedDesktopVersions: ["1.2.3"],
    agentPermissions: { rules: [{ action: "webfetch", resource: "*", effect: "deny", source: "Everyone" }] },
  });
  assert.equal(config.execution?.commands, "deny");
  const permission = { external_directory: { "*": "ask" } };
  const runtime = buildJidaiRuntimeConfigObjectFromSnapshot({ managedPolicy: config, permission });
  assert.deepEqual(runtime.permission, permission);
  assert.deepEqual(runtime.enabled_providers, ["ollama", "lmstudio"]);
});

// Native v2 external connections must obey the same model-access rule as API keys.
test("an organization that only allows assigned models also blocks native provider sign-in", async () => {
  const directory = await mkdtemp(join(tmpdir(), "jidai-integration-policy-"));
  const previous = process.env.JIDAI_RUNTIME_DB;
  process.env.JIDAI_RUNTIME_DB = join(directory, "runtime.sqlite");
  const config: ServerConfig = {
    host: "127.0.0.1", port: 0, token: "test", hostToken: "host-test", configPath: join(directory, "server.json"),
    approval: { mode: "auto", timeoutMs: 1000 }, corsOrigins: [], workspaces: [], authorizedRoots: [], readOnly: false,
    startedAt: Date.now(), tokenSource: "generated", hostTokenSource: "generated", logFormat: "json", logRequests: false,
  };
  let allowCustomProviders = false;
  let offline = false;
  const agentPermissions = { rules: [{ action: "mcp", resource: "*", effect: "deny", source: "Everyone" }] };
  const server = await serve({ hostname: "127.0.0.1", port: 0, fetch: () => offline
    ? new Response(null, { status: 403 })
    : Response.json({ allowCustomProviders, agentPermissions, execution: { commands: "deny" } }) });
  const policy = managedDesktopPolicy(config);
  const request = (method: string, path: string) => new Request(`http://localhost${path}`, {
    method,
    ...(method === "POST" ? { headers: { "content-type": "application/json" }, body: JSON.stringify({ method: "claude-login" }) } : {}),
  });
  try {
    await policy.setSession({ baseUrl: `http://127.0.0.1:${server.port}`, token: "test-token", orgId: "org_test" });
    await policy.current();
    for (const path of [
      "/engine2/api/integration/claude-agent/connect/external",
      "/engine2/api/integration/openai/connect/external",
      "/engine2/api/integration/claude%2Dagent/connect/external",
    ]) {
      await assert.rejects(policy.assertRequest(request("POST", path), path, true), { code: "organization_policy_denied" });
    }
    const read = "/engine2/api/integration/claude-agent";
    await policy.assertRequest(request("GET", read), read, true);
    const managed = "/engine2/api/integration/ipr_fixture/connection";
    await policy.assertRequest(request("POST", managed), managed, true);
    const model = "/engine2/api/session/ses_test/model";
    await assert.rejects(policy.assertRequest(new Request(`http://localhost${model}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: { providerID: "claude-agent", id: "sonnet" } }),
    }), model, true), { code: "organization_model_denied" });

    offline = true;
    await policy.current();
    await assert.rejects(policy.assert("model", { providerID: "claude-agent" }), { code: "organization_model_denied" });
    await policy.assert("shell", { command: "pwd" });
    offline = false;
    allowCustomProviders = true;
    await policy.current();
    const connect = "/engine2/api/integration/claude-agent/connect/external";
    await policy.assertRequest(request("POST", connect), connect, true);
    await assert.rejects(policy.assertAgentPermission("mcp", "example"), { code: "organization_policy_denied" });
    assert.deepEqual((await readGlobalRuntimeEngineConfig(config)).managedPolicy?.agentPermissions, agentPermissions);
  } finally {
    await policy.clearSession();
    await server.stop();
    if (previous === undefined) delete process.env.JIDAI_RUNTIME_DB;
    else process.env.JIDAI_RUNTIME_DB = previous;
    await rm(directory, { recursive: true, force: true });
  }
});
