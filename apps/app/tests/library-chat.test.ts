import { afterEach, expect, test } from "bun:test";
import { pluginAgentId } from "@jidai/types/plugin-agents";
import { createClientV2 } from "../src/app/lib/engine-v2-adapter";
import { libraryChatDraft } from "../src/react-app/domains/settings/library-chat";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

function fixtureClient(handler: (request: Request) => Promise<Response>) {
  Object.defineProperty(globalThis, "fetch", { configurable: true, value: (input: RequestInfo | URL, init?: RequestInit) => handler(new Request(input, init)) });
  return createClientV2("http://localhost:9/engine2", "/work", { token: "test" });
}

const model = { providerID: "provider", modelID: "model" };

test("a skill in this folder is picked by its name", () => {
  expect(libraryChatDraft({ skills: [{ name: "local" }] })).toBe("[skill local] ");
});

test("a revoked selection never silently falls back to Build", async () => {
  const id = pluginAgentId("plg_demo", "cob_lead");
  let granted = true;
  let sent = 0;
  const client = fixtureClient(async request => {
    const path = new URL(request.url).pathname;
    if (path.endsWith("/api/agent")) return Response.json({ data: [{ id: "build", mode: "primary" }, ...(granted ? [{ id, mode: "primary" }] : [])] });
    if (path.endsWith("/prompt")) sent++;
    return new Response(null, { status: 204 });
  });
  const send = () => client.session.promptAsync({ sessionID: "ses_new", model, agent: id, parts: [{ type: "text", text: "Review" }] });
  expect((await send()).error).toBeUndefined();
  granted = false;
  expect((await send()).error).toMatchObject({ name: "AgentUnavailable" });
  expect(sent).toBe(1);
});
