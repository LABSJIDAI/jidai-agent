import assert from "node:assert/strict";
import { test } from "node:test";
import { readHostResponse } from "../src/host-response.js";
import { createV2ContextBridge, postV2SessionWrite } from "../src/engine-v2-context-bridge.js";

for (const status of [200, 202, 204, 205]) {
  test(`an empty successful host response (${status}) has no payload`, async () => {
    assert.equal(await readHostResponse(new Response(null, { status })), null);
  });
}

test("nonempty host JSON retains its value", async () => {
  for (const payload of [{ data: { id: "ses_test" } }, [], null, false, 0, "ok"]) {
    assert.deepEqual(await readHostResponse(Response.json(payload)), payload);
  }
});

test("failed host requests retain their HTTP status and JSON message", async () => {
  await assert.rejects(readHostResponse(Response.json({ message: "Model unavailable" }, { status: 409 })),
    { message: "Jidai request failed (409): Model unavailable" });
  await assert.rejects(readHostResponse(Response.json({ message: 123 }, { status: 403 })),
    { message: "Jidai request failed (403)" });
  await assert.rejects(readHostResponse(new Response(null, { status: 503 })),
    { message: "Jidai request failed (503)" });
});

test("malformed nonempty host responses are not treated as empty success", async () => {
  for (const status of [200, 500]) {
    for (const body of ["not json", "{", " "]) {
      await assert.rejects(readHostResponse(new Response(body, { status })), SyntaxError);
    }
  }
});

for (const failure of ["http", "json"]) {
  test(`a failed model response (${failure}) must not dispatch a prompt`, async () => {
    const paths: string[] = [];
    await assert.rejects(postV2SessionWrite("/workspace/ws1/engine1/session/created/prompt_async", {
      model: { providerID: "test-provider", modelID: "test-model" },
      parts: [{ type: "text", text: "Do not start" }],
    }, async (path) => {
      paths.push(path);
      const response = failure === "http"
        ? new Response(null, { status: 409 })
        : new Response("malformed JSON");
      return readHostResponse(response);
    }), failure === "http" ? /Jidai request failed \(409\)/ : SyntaxError);
    assert.deepEqual(paths, ["/workspace/ws1/engine2/api/session/created/model"]);
  });
}

test("a created session carries no metadata other than a well-formed link to its parent", async () => {
  const bodies: unknown[] = [];
  const post = async (_path: string, body: Record<string, unknown>) => {
    bodies.push(body);
    return { data: { id: "created", title: "T" } };
  };
  await postV2SessionWrite("/workspace/ws1/engine1/session", {
    title: "T", metadata: { jidaiSessionLink: { kind: "sub", parentID: "caller", extra: "dropped" }, other: "dropped" },
  }, post);
  await postV2SessionWrite("/workspace/ws1/engine1/session", {
    title: "T", metadata: { jidaiSessionLink: { kind: "owner", parentID: "caller" } },
  }, post);
  await postV2SessionWrite("/workspace/ws1/engine1/session", { title: "T", metadata: "not an object" }, post);
  assert.deepEqual(bodies, [
    { title: "T", metadata: { jidaiSessionLink: { kind: "sub", parentID: "caller" } } },
    { title: "T" },
    { title: "T" },
  ]);
});
