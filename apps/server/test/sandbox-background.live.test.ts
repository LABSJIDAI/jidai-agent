import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { computersFixture } from "./fixtures/computers.js";
import { createMicrosandboxProvider } from "@jidai/sandbox-microsandbox";
import { createSandboxToolHost } from "../src/sandbox-tool-host.js";
import { sandboxImagePin } from "../src/packaged-sandbox-assets.js";
import { randomUUID } from "node:crypto";
import { createLocalSandboxRuntime } from "../src/local-sandbox-runtime.js";

test("the selected Local sandbox has internet access without sharing its network with Force mode", {
  skip: process.env.MICROSANDBOX_LIVE !== "1" || process.env.JIDAI_LIVE_GITHUB !== "1", timeout: 150_000,
}, async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "sandbox-selection-")));
  const dir = join(root, "work");
  await mkdir(dir);
  await writeFile(join(root, "unshared"), "private");
  const config = computersFixture(dir, root);
  config.workspaces = [{ id: "test", workspaceType: "local", name: "Test", preset: "starter", path: dir }];
  let force = false;
  const runtime = createLocalSandboxRuntime(config, {
    settings: async () => ({ useSandbox: force, forceSandbox: force }),
    access: async () => ({ scope: "test", enabled: true }), externalDirectories: async () => ({}),
  });
  t.after(async () => { await runtime.close(); await rm(root, { recursive: true, force: true }); });
  const options = { sessionID: "test", signal: t.signal };
  const command = `set -e
test ! -e ../unshared
test "$(id -u)" = 0
git ls-remote https://github.com/LABSJIDAI/jidai-agent.git HEAD
touch /tmp/selection-marker
echo online > proof`;
  const online = await runtime.executeComputerCall(dir, { tool: "shell", input: { command, cwd: dir, timeoutMs: 60_000 } }, options);
  assert.equal(online.metadata.exitCode, 0, online.content[0]?.text);
  assert.match(online.content[0]!.text, /[0-9a-f]{40}\s+HEAD/);
  force = true;
  const offline = await runtime.execute(dir, "shell", {
    command: `test -f proof && test ! -e /tmp/selection-marker && test -z "$(ip route)"`,
  }, options);
  assert.equal(offline.metadata.exitCode, 0, offline.content[0]?.text);
});

test("an unattended job keeps only its own guest active, then idle shutdown resumes", {
  skip: process.env.MICROSANDBOX_LIVE !== "1", timeout: 200_000,
}, async t => {
  const provider = createMicrosandboxProvider({ image: sandboxImagePin().reference, network: { egress: "none" } });
  const handle = await provider.create({
    idempotencyKey: `job-${randomUUID()}`, image: provider.currentImage(), labels: {}, env: {}, storage: [], exposePorts: [],
    lifecycle: { autoStopMinutes: 0.75 },
  }, { timeoutMs: 30_000 });
  t.after(() => provider.destroy(handle, { timeoutMs: 15_000 }));
  const host = createSandboxToolHost({ provider, acquire: async () => handle, cwd: "/tmp" });
  const launch = await host.execute("shell", { command: "sleep 55; echo finished > frame", background: true });
  assert.equal(launch.metadata.exitCode, 0);
  await delay(72_000, undefined, { signal: t.signal });
  assert.equal((await provider.inspect(handle)).state, "running");
  assert.equal((await host.execute("shell", { command: "cat frame" })).content[0]?.text.trim(), "finished");
  await delay(55_000, undefined, { signal: t.signal });
  assert.equal((await provider.inspect(handle)).state, "stopped");
});
