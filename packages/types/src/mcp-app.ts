import { z } from "zod"

/** Every App's own MCP server opens it with this one tool. */
export const MCP_APP_PARALLEL_RESOLVE_CAPABILITY = "jidai/parallelArtifactResolve"
export const MCP_APP_LAUNCH_TOOL_NAME = "open_app"

export const mcpAppIdSchema = z.string().length(30).regex(/^cob_[0-7][0-9a-hjkmnp-tv-z]{25}$/u)
export const mcpAppRevisionIdSchema = z.string().length(30).regex(/^cov_[0-7][0-9a-hjkmnp-tv-z]{25}$/u)

export function parseMcpAppResourceUri(uri: string): { appId: string; revisionId: string } | null {
  const match = /^ui:\/\/jidai\/apps\/([^/]+)\/revisions\/([^/]+)\/index\.html$/u.exec(uri)
  if (!match || match[0] !== uri) return null
  const appId = mcpAppIdSchema.safeParse(match[1])
  const revisionId = mcpAppRevisionIdSchema.safeParse(match[2])
  return appId.success && revisionId.success ? { appId: appId.data, revisionId: revisionId.data } : null
}

