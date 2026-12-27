import type { EngineSessionErrorPresentation } from "../sync/session-error";

export function sessionRetryOwner(input: {
  transcript: { presentation: EngineSessionErrorPresentation | null } | null;
  direct?: { available: boolean };
}): "direct" | "transcript" | null {
  if (input.direct) return input.direct.available ? "direct" : null;
  return input.transcript !== null && input.transcript.presentation?.recoveryPrompt !== null ? "transcript" : null;
}
