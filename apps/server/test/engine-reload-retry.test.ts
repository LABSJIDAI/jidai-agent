import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { EngineReloadRetry } from "../src/engine-reload-retry.js";
import { refreshRoutedV2Providers } from "../src/server.js";

async function until(done: () => boolean) {
  for (let attempt = 0; !done() && attempt < 100; attempt++) await delay(10);
}

test("a refresh of the providers stays pending until the engine runs, and a failed one is said and tried again", { timeout: 5000 }, async () => {
  const previousRetry = process.env.JIDAI_ENGINE_RELOAD_RETRY_MS;
  process.env.JIDAI_ENGINE_RELOAD_RETRY_MS = "10";
  const warnings: string[] = [];
  const released = Promise.withResolvers<void>();
  let running = false;
  let failing = true;
  let refreshes = 0;
  let done = 0;
  const engine = {
    connection: () => running ? { url: "http://127.0.0.1:1", username: "", password: "" } : undefined,
    async refreshProviders() {
      refreshes += 1;
      if (failing) throw new Error("Provider refresh failed");
      done += 1;
      if (done === 1) await released.promise;
    },
  };
  const retry = new EngineReloadRetry({
    reloadEngine: () => refreshRoutedV2Providers(engine),
    engineBusy: async () => false,
    logger: { warn: (message, context) => { warnings.push(`${message}: ${context?.message}`); } },
  });
  try {
    retry.mark();
    await delay(50);
    assert.equal(refreshes, 0);
    assert.deepEqual(warnings, []);

    running = true;
    await until(() => warnings.length > 0);
    assert.equal(warnings[0], "The engine could not be reloaded; trying again later: Provider refresh failed");

    failing = false;
    await until(() => done === 1);
    // A change that arrives while a refresh runs is not swallowed by it.
    retry.mark();
    released.resolve();
    await until(() => done === 2);
    assert.equal(done, 2);
    await delay(50);
    assert.equal(done, 2);
  } finally {
    released.resolve();
    retry.stop();
    if (previousRetry === undefined) delete process.env.JIDAI_ENGINE_RELOAD_RETRY_MS;
    else process.env.JIDAI_ENGINE_RELOAD_RETRY_MS = previousRetry;
  }
});

test("a running task holds the reload back", { timeout: 5000 }, async () => {
  const previousRetry = process.env.JIDAI_ENGINE_RELOAD_RETRY_MS;
  process.env.JIDAI_ENGINE_RELOAD_RETRY_MS = "10";
  let busy = true;
  let reloads = 0;
  const retry = new EngineReloadRetry({
    reloadEngine: async () => { reloads += 1; return { action: "updated_live" }; },
    engineBusy: async () => busy,
    logger: { warn: (message) => assert.fail(message) },
  });
  try {
    retry.mark();
    await delay(50);
    assert.equal(reloads, 0);
    busy = false;
    await until(() => reloads > 0);
    await delay(50);
    assert.equal(reloads, 1);
  } finally {
    retry.stop();
    if (previousRetry === undefined) delete process.env.JIDAI_ENGINE_RELOAD_RETRY_MS;
    else process.env.JIDAI_ENGINE_RELOAD_RETRY_MS = previousRetry;
  }
});
