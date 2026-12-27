import { describe, expect, test } from "bun:test";
import { GATEWAY_USAGE_LIMIT_ERROR_CODE } from "@jidai/types/den/gateway-usage-limits";
import { presentEngineSessionError } from "../src/react-app/domains/session/sync/session-error";

function gatewayReply(provider?: { id: string; name: string }) {
  const headers = {
    "content-type": "application/json;charset=utf-8", "retry-after": "43200",
    "x-jidai-error-code": GATEWAY_USAGE_LIMIT_ERROR_CODE, "x-jidai-usage-state": "blocked",
  };
  const body = JSON.stringify({ error: {
    type: "usage_limit_error", code: GATEWAY_USAGE_LIMIT_ERROR_CODE, source: "jidai_gateway",
    message: provider
      ? `You have reached your AI Gateway usage limit for ${provider.name}. Models from another provider may still be available.`
      : "You have reached your AI Gateway usage limit.",
    details: { retryAt: "2026-11-20T00:00:00.000Z", ...(provider ? { provider } : {}) },
  } });
  return { headers, body };
}

describe("a used-up AI Gateway limit", () => {

  test("engine v1 without the policy headers is still the limit", async () => {
    const { body } = gatewayReply();
    const presentation = presentEngineSessionError({ name: "APIError", data: { message: "Too many requests", statusCode: 429, responseBody: body } });
    expect(presentation.kind).toBe("gateway-usage-limit");
    expect(presentation.gatewayUsage).toBeUndefined();
  });

  test("engine v2's HTTP 429 text with the gateway body is the limit", async () => {
    const { body } = gatewayReply();
    const presentation = presentEngineSessionError({ name: "UnknownError", data: { message: `Provider request failed with HTTP 429: ${body}` } });
    expect(presentation.kind).toBe("gateway-usage-limit");
    expect(presentation.title).toBe("You’ve reached your AI Gateway usage limit");
  });

  test("engine v2's bare gateway message is the limit", () => {
    const presentation = presentEngineSessionError({ name: "UnknownError", data: { message: "You have reached your AI Gateway usage limit." } });
    expect(presentation.kind).toBe("gateway-usage-limit");
    expect(presentation.description).toBe("Wait for your limit to reset, or ask your admin for more.");
  });

  test("a provider limit suggests another provider's model", async () => {
    const { headers, body } = gatewayReply({ id: "prov_1", name: "Anthropic" });
    for (const error of [
      { name: "APIError", data: { message: "Too many requests", statusCode: 429, responseHeaders: headers, responseBody: body } },
      { name: "UnknownError", data: { message: "You have reached your AI Gateway usage limit for Anthropic. Models from another provider may still be available." } },
    ]) {
      const presentation = presentEngineSessionError(error);
      expect(presentation.kind).toBe("gateway-usage-limit");
      expect(presentation.description).toContain("another provider");
    }
  });

  test("an ordinary 429 or the code on another status stays as it was", () => {
    expect(presentEngineSessionError({ name: "APIError", data: { message: "Too many requests", statusCode: 429, responseBody: "{}" } }).kind).toBe("rate-limited");
    expect(presentEngineSessionError({ name: "APIError", data: { message: "Bad gateway", statusCode: 502, responseBody: GATEWAY_USAGE_LIMIT_ERROR_CODE } }).kind).toBe("provider-unavailable");
  });
});
