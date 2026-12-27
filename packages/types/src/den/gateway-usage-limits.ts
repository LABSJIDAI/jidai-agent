export const GATEWAY_USAGE_LIMIT_ERROR_CODE = "jidai_gateway_usage_limit_exceeded"
/** Every Gateway usage-limit message starts with this, with or without a provider name. */
export const GATEWAY_USAGE_LIMIT_MESSAGE = "You have reached your AI Gateway usage limit"
export function hasGatewayUsageLimitHttpMarker(
  response: Pick<Response, "status" | "headers">,
): boolean {
  return (
    response.status === 429 &&
    response.headers.get("X-Jidai-Error-Code") === GATEWAY_USAGE_LIMIT_ERROR_CODE &&
    response.headers.get("X-Jidai-Usage-State") === "blocked"
  )
}
