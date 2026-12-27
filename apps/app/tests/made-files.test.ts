import { expect, test } from "bun:test";
import type { UIMessage } from "ai";

import { writtenIn } from "../src/brand/files/made-files";
import { compareProviders, isOftenUsed } from "../src/app/utils/providers";

const did = (toolName: string, input: unknown, state = "output-available") => ({ type: "dynamic-tool", toolCallId: `${toolName}-${JSON.stringify(input)}`, toolName, state, input, output: "done" });
const says = (role: "user" | "assistant", ...parts: unknown[]) => ({ id: role, role, parts }) as unknown as UIMessage;

test("below an answer stands what it wrote, and nothing it only read", () => {
  const files = writtenIn([says("assistant",
    did("write", { filePath: "/home/me/November.md", content: "x" }),
    did("edit", { filePath: "/home/me/November.md" }),
    did("read", { filePath: "/home/me/Letter.md" }),
    did("write", { filePath: "/home/me/.jidai-code/jidai.json", content: "{}" }),
    did("write", { filePath: "/home/me/Half.md" }, "input-available"))]);
  expect(files.map((file) => file.name)).toEqual(["November.md"]);
});

test("what most people have a sign-in or a key for comes first", () => {
  const sorted = [{ id: "abacus" }, { id: "xai" }, { id: "openai" }, { id: "anthropic" }].sort(compareProviders);
  expect(sorted.map(({ id }) => id)).toEqual(["anthropic", "openai", "xai", "abacus"]);
  expect([isOftenUsed("openai"), isOftenUsed("abacus")]).toEqual([true, false]);
});
