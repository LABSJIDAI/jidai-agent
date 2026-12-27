import type { UIMessage } from "ai";

import { presentEngineSessionError } from "../sync/session-error";
import { createSessionErrorUIMessage } from "../sync/usechat-adapter";

export const FAILURE_SCENARIOS = ["stream-stall", "raw-error", "model-busy"] as const;
export type FailureScenario = (typeof FAILURE_SCENARIOS)[number];

export function isFailureScenario(value: unknown): value is FailureScenario {
  return FAILURE_SCENARIOS.some((scenario) => scenario === value);
}

function failedEngineTurn(sessionId: string, now: number, question: string, error: unknown): UIMessage[] {
  return [
    { id: `${sessionId}:failure-user`, role: "user", parts: [{ type: "text", text: question }], metadata: { engine: { created: now } } },
    {
      id: `${sessionId}:failure-steps`, role: "assistant",
      parts: [
        { type: "dynamic-tool", toolName: "read", toolCallId: `${sessionId}:failure-read`, state: "output-available", input: { filePath: "/Users/me/notes/launch-plan.md" }, output: "" },
        { type: "dynamic-tool", toolName: "grep", toolCallId: `${sessionId}:failure-grep`, state: "output-available", input: { pattern: "pricing", path: "notes" }, output: "" },
      ],
      metadata: { engine: { created: now + 1_000, completed: now + 9_000 } },
    },
    createSessionErrorUIMessage(`${sessionId}:failure`, presentEngineSessionError(error), { created: now + 40_000 }),
  ];
}

export function createFailureScenarioEvalMessages(sessionId: string, scenario: FailureScenario): UIMessage[] {
  const now = Date.now() - 120_000;
  switch (scenario) {
    case "stream-stall":
      return failedEngineTurn(sessionId, now, "Keep everything in one folder for now and drop the Linear sync.",
        { name: "APIError", data: { message: "API Error: Stream idle timeout - no chunks received" } });
    case "raw-error":
      return failedEngineTurn(sessionId, now, "Summarise the launch plan.",
        { name: "UnknownError", data: { message: "TypeError: Cannot read properties of undefined (reading 'content')" } });
    case "model-busy":
      return failedEngineTurn(sessionId, now, "Summarise the launch plan.",
        { name: "APIError", data: { message: "Service Unavailable", statusCode: 503 } });
  }
}
