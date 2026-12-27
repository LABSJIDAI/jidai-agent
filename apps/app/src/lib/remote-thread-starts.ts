import type { DynamicToolUIPart } from "ai"

import { codeModeToolCalls } from "@/lib/code-mode-tools"

export function codeModeCallsWithResults(part: DynamicToolUIPart): DynamicToolUIPart[] | null {
  const calls = codeModeToolCalls(part)
  if (!calls || calls.length !== 1 || part.state !== "output-available") return calls
  const only = calls[0]
  if (!only || only.state !== "output-available" || only.output !== undefined) return calls
  return [{ ...only, output: part.output }]
}

