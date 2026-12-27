/** The runtime provider id desktops register every Smart Router model under. */
export const AUTO_ROUTER_PROVIDER_ID = "jidai-auto"

/**
 * Response headers the gateway adds to an Auto response, and the same values
 * on the first streamed chunk under `jidai_route`.
 */
export const AUTO_ROUTER_RESPONSE_MODEL_HEADER = "x-jidai-auto-model"
export const AUTO_ROUTER_RESPONSE_PROVIDER_HEADER = "x-jidai-auto-provider"
export const AUTO_ROUTER_RESPONSE_THINKING_HEADER = "x-jidai-auto-thinking"
/** The routed model's display name, URI-encoded so any name fits in a header. */
export const AUTO_ROUTER_RESPONSE_MODEL_NAME_HEADER = "x-jidai-auto-model-name"

/**
 * The desktop records each Auto turn's routing decision in the engine
 * session's metadata under this key, so the chat can say which model answered.
 */
export const AUTO_ROUTER_SESSION_ROUTES_KEY = "jidaiAutoRoutes"
/** Most routing decisions kept per session; older ones are dropped first. */
export const AUTO_ROUTER_SESSION_ROUTES_MAX = 50

/** One routing decision: when the gateway's response arrived and the model it chose. */
export type AutoRouterReplyRoute = {
  at: number
  provider: string
  model: string
  name?: string
  thinking: string
}

/** Reads recorded routing decisions, oldest first, dropping malformed entries. */
export function autoRouterReplyRoutes(value: unknown): AutoRouterReplyRoute[] {
  if (!Array.isArray(value)) return []
  const routes: AutoRouterReplyRoute[] = []
  for (const item of value) {
    if (!isRecord(item)) continue
    const { at, provider, model, name, thinking } = item
    if (typeof at !== "number" || !Number.isFinite(at) || typeof model !== "string" || !model) continue
    routes.push({
      at,
      provider: typeof provider === "string" ? provider : "",
      model,
      ...(typeof name === "string" && name.trim() ? { name: name.trim() } : {}),
      thinking: typeof thinking === "string" ? thinking : "default",
    })
  }
  return routes.sort((a, b) => a.at - b.at)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
