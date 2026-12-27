import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js"
import type { JidaiMcpAppToolResult } from "@/app/lib/jidai-server"

export function standardMcpToolResult(result: JidaiMcpAppToolResult) {
  return CallToolResultSchema.parse({
    content: result.content,
    ...(result.structuredContent ? { structuredContent: result.structuredContent } : {}),
    ...(result.isError !== undefined ? { isError: result.isError } : {}),
    ...(result._meta ? { _meta: result._meta } : {}),
  })
}

