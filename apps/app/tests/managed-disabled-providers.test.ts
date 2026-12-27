import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { createClient } from "../src/app/lib/engine-client";
import { createJidaiServerClient } from "../src/app/lib/jidai-server";
import { readManagedDisabledProviders } from "../src/react-app/domains/connections/managed-engine-config";

const RUNTIME_PATH = "/workspace/workspace/runtime-config/disabled-providers";

beforeEach(() => {
  GlobalRegistrator.register({ url: "http://localhost:5173/" });
});
afterEach(async () => {
  await GlobalRegistrator.unregister();
});

function mockServer(runtime: { list: string[] }, v1Config: Record<string, unknown> = {}) {
  const writes: string[][] = [];
  const fetch = spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const path = new URL(request.url).pathname;
    if (path === RUNTIME_PATH && request.method === "POST") {
      const body: unknown = await request.json();
      const providers = typeof body === "object" && body !== null && "providers" in body && Array.isArray(body.providers)
        ? body.providers.filter((entry): entry is string => typeof entry === "string") : [];
      writes.push(providers);
      runtime.list = providers;
      return Response.json({ ok: true, disabledProviders: providers });
    }
    if (path === RUNTIME_PATH) return Response.json({ ok: true, disabledProviders: runtime.list });
    if (path === "/engine1/config") return Response.json(v1Config);
    return Response.json({});
  });
  return { writes, restore: () => fetch.mockRestore() };
}

const server = () => createJidaiServerClient({ baseUrl: "http://localhost:8787", token: "client", hostToken: "host" });

test("ENG-994: v1 reads include a provider disabled on the server before v1 reloads", async () => {
  // v2 chat routing never reloads v1, so its config still lacks the provider
  // the person just disconnected. The Disconnect check then failed with
  // "Disconnection could not be verified".
  const runtime = { list: ["engine", "remote"] };
  const mock = mockServer(runtime, { disabled_providers: ["engine"] });
  try {
    const disabled = await readManagedDisabledProviders({
      engineApi: createClient("http://localhost:8787/engine1", "/workspace", { mode: "jidai", token: "client" }),
      jidaiClient: server(),
      workspaceId: "workspace",
      workspaceType: "local",
    });
    expect(disabled).toEqual(["engine", "remote"]);
  } finally {
    mock.restore();
  }
});

test("ENG-994: v1 reads outside a managed local workspace still come from the engine config", async () => {
  const runtime = { list: ["remote"] };
  const mock = mockServer(runtime, { disabled_providers: ["engine"] });
  try {
    const disabled = await readManagedDisabledProviders({
      engineApi: createClient("http://localhost:8787/engine1", "/workspace", { mode: "jidai", token: "client" }),
      jidaiClient: server(),
      workspaceId: "workspace",
      workspaceType: "remote",
    });
    expect(disabled).toEqual(["engine"]);
  } finally {
    mock.restore();
  }
});
