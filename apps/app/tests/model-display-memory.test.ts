import { afterAll, afterEach, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { readModelDisplayMemory, rememberModelDisplayNames } from "../src/react-app/domains/session/surface/model-display-memory";
import { workspaceModelScope } from "../src/react-app/kernel/model-config";

const ownedDom = typeof window === "undefined";
if (ownedDom) GlobalRegistrator.register({ url: "http://localhost/" });
afterEach(() => window.localStorage.removeItem("jidai.modelDisplayMemory.v1"));
afterAll(async () => { if (ownedDom) await GlobalRegistrator.unregister(); });
const model = { providerID: "ipr_fixture", modelID: "gwm_opus", title: "Claude Opus 4.5" };

test("cold-start names and maker survive removal without crossing an identity scope", () => {
  rememberModelDisplayNames("member-a/workspace", new Map(), [model]);
  const remembered = readModelDisplayMemory("member-a/workspace").get("ipr_fixture/gwm_opus");
  expect(remembered).toEqual(model);
  expect(readModelDisplayMemory("member-b/workspace").size).toBe(0);
});

test("display identity survives a local port change and v1-to-v2 migration", () => {
  const scope = (port: number, engine: string, profileId = "profile-a") => JSON.stringify(["member-a", workspaceModelScope({
    profileId, workspaceId: "workspace-a", engineUrl: `http://127.0.0.1:${port}/workspace/workspace-a/${engine}`, localRuntime: true,
  })]);
  rememberModelDisplayNames(scope(8787, "engine1"), new Map(), [model]);
  expect(readModelDisplayMemory(scope(8788, "engine2")).get("ipr_fixture/gwm_opus")).toEqual(model);
  expect(readModelDisplayMemory(scope(8788, "engine2", "profile-b")).size).toBe(0);
});

test("only bounded public identity/title metadata is retained", () => {
  const memory = readModelDisplayMemory("scope");
  rememberModelDisplayNames("scope", memory, [model, { providerID: "ipr_opaque", modelID: "gwm_opaque", title: "gwm_opaque" }]);
  expect(readModelDisplayMemory("scope").size).toBe(1);
  expect(window.localStorage.getItem("jidai.modelDisplayMemory.v1")).not.toContain("description");
  rememberModelDisplayNames("scope", memory, Array.from({ length: 250 }, (_, index) => ({ providerID: "local", modelID: `id-${index}`, title: `Model ${index}` })));
  expect(readModelDisplayMemory("scope").size).toBe(200);
});

test("malformed storage never becomes a model name or entitlement", () => {
  window.localStorage.setItem("jidai.modelDisplayMemory.v1", "not json");
  expect(readModelDisplayMemory("scope").size).toBe(0);
  window.localStorage.setItem("jidai.modelDisplayMemory.v1", JSON.stringify({ scope: [null, { providerID: 12 }, { providerID: "ipr_x", modelID: "gwm_y", title: "ipr_leaked" }] }));
  expect(readModelDisplayMemory("scope").size).toBe(0);
});
