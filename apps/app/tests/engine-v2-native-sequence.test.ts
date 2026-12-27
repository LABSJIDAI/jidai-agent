import { afterEach, expect, test } from "bun:test";
import { createClientV2 } from "../src/app/lib/engine-v2-adapter";

const localBase = "http://127.0.0.1:9/workspace/ws_1/engine2";
const originalFetch = globalThis.fetch;
const model = { providerID: "jidai", modelID: "model-a" };
const agents = [{ id: "build", name: "Build", mode: "primary", hidden: false }];

afterEach(() => { globalThis.fetch = originalFetch; });

function nativeEngine() {
  const requests: string[] = [];
  const bodies = new Map<string, unknown>();
  const serve: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname.replace(/^.*\/engine2/, "");
    requests.push(`${request.method} ${path}`);
    if (request.method !== "GET" && request.method !== "DELETE") {
      bodies.set(`${request.method} ${path}`, await request.json());
    }
    if (path === "/api/agent") return Response.json({ data: agents });
    if (request.method === "POST" && path === "/api/session") {
      return Response.json({ data: { id: "ses_native", title: "Native", time: { created: 5, updated: 6 } } });
    }
    return Response.json({ data: {} });
  };
  return { requests, bodies, serve };
}

test("create, prompt and delete keep their request sequence", async () => {
  const native = nativeEngine();
  Object.defineProperty(globalThis, "fetch", { configurable: true, value: native.serve });
  const client = createClientV2(localBase, "/workspace", {});
  const created = await client.session.create({ title: "Plan the week", model: { providerID: "jidai", id: "model-a" } });
  const prompted = await client.session.promptAsync({
    sessionID: "ses_native", messageID: "msg_given", model, agent: "build", system: "Context", parts: [{ type: "text", text: "Hello" }],
  });
  const removed = await client.session.delete({ sessionID: "ses_native" });
  expect(native.requests).toEqual([
    "POST /api/session",
    "POST /api/session/ses_native/model",
    "GET /api/agent",
    "POST /api/session/ses_native/agent",
    "PUT /api/experimental/session/ses_native/instructions/entries/jidai-context",
    "POST /api/session/ses_native/prompt",
    "DELETE /api/session/ses_native",
  ]);
  expect(created.data).toMatchObject({ id: "ses_native", title: "Native", time: { created: 5, updated: 6 } });
  expect(prompted.error).toBeUndefined();
  expect(removed.data).toBe(true);
  expect(native.bodies.get("POST /api/session")).toEqual({
    model: { providerID: "jidai", id: "model-a" }, title: "Plan the week", location: { directory: "/workspace" },
  });
  expect(native.bodies.get("POST /api/session/ses_native/prompt")).toMatchObject({ text: "Hello", id: "msg_given", delivery: "steer" });
});
