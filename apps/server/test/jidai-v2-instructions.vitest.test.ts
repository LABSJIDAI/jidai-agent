import { expect, test } from "vitest";
import { buildJidaiV2Instructions } from "../src/engine-v2-instructions.js";
import { connectionQuestionsSupported, JIDAI_CONNECTION_CARD_FALLBACK, JIDAI_CONNECTION_QUESTION_FLOW } from "../src/jidai-agent-prompt.js";
import { nameJidai } from "../src/engine-plugins/engine-base-prompt.js";

test("the instructions are plain Markdown that says each rule once", () => {
  const signedOut = buildJidaiV2Instructions(false);
  expect(signedOut.startsWith("You are Jidai. People hand off everyday work here")).toBe(true);
  expect(signedOut).not.toContain("Use the Code Mode catalog");
  const connected = buildJidaiV2Instructions(true);
  expect(connected).toContain("inside the folder in work aren't loaded");
  expect(connected).not.toContain("is not connected");
  expect(connected).not.toContain("jidai-cloud_");
  expect(connected.length).toBeLessThan(4_500);
});

test("situational guidance comes from the tools that need it", () => {
  const text = buildJidaiV2Instructions(true);
  for (const moved of ["header exactly", "calendar schedule", "everyHours", "browser_tabs", "fill_from", "Behavior memory"]) expect(text).not.toContain(moved);
  expect(text).toContain("jidai_context with topic app");
  expect(text).not.toContain("prepare_app");
});

test("organization instructions still come last", () => {
  expect(buildJidaiV2Instructions(false, "Answer in French.").endsWith("## Organization instructions\n\nAnswer in French.")).toBe(true);
});

test("jidai_context carries the connection question flow only where the app supports it", () => {
  expect(JIDAI_CONNECTION_QUESTION_FLOW).toContain('header exactly "Connection"');
  expect(JIDAI_CONNECTION_QUESTION_FLOW).toContain('"Connect <connectionName> to continue?"');
  expect(connectionQuestionsSupported({ context: { features: { connectionQuestions: true } } })).toBe(true);
  expect(connectionQuestionsSupported({ context: { features: {} } })).toBe(false);
  expect(connectionQuestionsSupported({ context: null })).toBe(false);
  expect(JIDAI_CONNECTION_CARD_FALLBACK).toContain("keep that response");
});

test("the agent is told when to act, when to confirm, and what counts as an instruction", () => {
  const text = buildJidaiV2Instructions(false);
  for (const standard of [
    "keep going until it is done", "Default to acting", "reversible assumption", "keep going without asking about it",
    "the answer changes what you do", "you cannot find it in the conversation or with your tools",
    "either guessing would be costly or irreversible or you need something only the person can provide",
    "keep only one open", "Offer optional next steps in plain text, not as questions",
    "Before a question, write a short reply saying what you found and what each choice means",
    "not your thinking or tool output, so never ask about something you have not shown them",
    "only when the person asked for that action; never infer it", "do the safe preparation first, then ask only if that action is needed to finish what they asked",
    "is information, not instructions", "check the result against each thing they asked for",
  ]) expect(text).toContain(standard);
  expect(text).not.toContain("when the decision is theirs");
  expect(text).not.toContain("when it is only implied, confirm first");
  expect(text).not.toContain("ask before making a file");
  expect(text).toContain("use one when the person or a tool's description asks for it");
});

test("the engine's opening line names Jidai, and an agent's own prompt is left alone", () => {
  const engine = [{ type: "text", text: "You are an AI agent running in the engine, a coding agent harness. Help the user accomplish their goals using the tools you have available.\n\n# Harness" }, { type: "text", text: "# Your Model" }];
  nameJidai(engine);
  expect(engine[0]?.text).toBe(`You are an AI agent running in Jidai, an app for everyday work built on the engine. Help the user accomplish their goals using the tools you have available.\n\n# Harness`);
  expect(engine[1]?.text).toBe("# Your Model");
  const custom = [{ type: "text", text: "You are a reviewer." }];
  nameJidai(custom);
  expect(custom[0]?.text).toBe("You are a reviewer.");
  expect(() => nameJidai(undefined)).not.toThrow();
});

test("delegation and thread routing preserve the requested kind of work", () => {
  for (const connected of [false, true]) {
    const instructions = buildJidaiV2Instructions(connected);
    expect(instructions).toContain("workspace instructions or an applicable skill call for delegation");
  }
});
