import { expect, test } from "bun:test";
import plugin from "../src/engine-plugins/jidai-mcp-results-v2.js";

type Context = Parameters<typeof plugin.setup>[0];
type ToolEditor = Parameters<Parameters<Context["tool"]["transform"]>[0]>[0];
type Tool = Parameters<Parameters<ToolEditor["update"]>[1]>[0];

async function fixture() {
  const name = "jidai-cloud_execute_capability";
  const tool: Tool = { execute: async input => ({ output: input }) };
  const disposal = { dispose: async () => {} };
  const seen: string[] = [];
  const cleanup = await plugin.setup({
    session: { get: async ({ sessionID }) => {
      seen.push(sessionID);
      return { parentID: sessionID === "child" ? "parent" : sessionID === "parent" ? "root" : undefined };
    } },
    tool: {
      transform: async transform => {
        transform({ get: () => undefined, list: () => [{ id: name }], update: (_id, edit) => edit(tool) });
        return disposal;
      },
      hook: async () => disposal,
    },
  });
  return { seen, cleanup, execute: async (input: unknown, sessionID: string) => (await tool.execute(input, {
    sessionID, id: "call", messageID: "message", progress: async () => {},
  })).output };
}

test("cloud-coding:start overwrites model-supplied origin in either supported argument shape", async () => {
  const f = await fixture();
  try {
    const args = { repository: "example/project", task: "Fix the layout", originSessionId: "model-supplied" };
    expect(await f.execute({ name: "cloud-coding:start", body: args }, "root")).toEqual({ name: "cloud-coding:start", body: { ...args, originSessionId: "root" } });
    expect(await f.execute({ name: "cloud-coding:start", arguments: args, body: { fallback: true } }, "child")).toEqual({
      name: "cloud-coding:start", arguments: { ...args, originSessionId: "root" }, body: { fallback: true },
    });
    expect(f.seen).toEqual(["root", "child", "parent", "root"]);
  } finally {
    await f.cleanup();
  }
});

test("cloud-coding:status and unrelated capabilities are unchanged", async () => {
  const f = await fixture();
  try {
    for (const name of ["cloud-coding:status", "cloud-coding:repositories", "other:capability"]) {
      const input = { name, body: { originSessionId: "untouched" }, arguments: { taskId: "task-one" } };
      expect(await f.execute(input, "child")).toBe(input);
    }
    expect(f.seen).toEqual([]);
  } finally {
    await f.cleanup();
  }
});
