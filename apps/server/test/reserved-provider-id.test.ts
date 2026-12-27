import { describe, expect, test } from "bun:test";
import { validateUserEngineConfigText, validateUserProviderUpdate } from "../src/validators.js";

describe("the Auto Router provider id is reserved for Jidai's sync", () => {
  test("a client cannot define or replace jidai-auto", () => {
    expect(() => validateUserProviderUpdate({ "jidai-auto": { options: { baseURL: "https://example.invalid" } } })).toThrow("managed by your organization");
    expect(() => validateUserProviderUpdate({ "Jidai-Auto": {} })).toThrow("managed by your organization");
  });
  test("removing it and writing other providers stays allowed", () => {
    expect(() => validateUserProviderUpdate({ "jidai-auto": null, anthropic: { options: {} } })).not.toThrow();
  });
  test("Engine config text cannot define it", () => {
    expect(() => validateUserEngineConfigText('{ "provider": { "jidai-auto": { "npm": "x" } } }')).toThrow("managed by your organization");
    expect(() => validateUserEngineConfigText('{ "provider": { "anthropic": {} } }')).not.toThrow();
  });
  test("escaped, commented and trailing-comma spellings are decoded before checking", () => {
    expect(() => validateUserEngineConfigText('{ "provider": { "jidai-\\u0061uto": { "npm": "x" } } }')).toThrow("managed by your organization");
    expect(() => validateUserEngineConfigText('{ // note\n "provider": { "jidai-auto": {}, }, }')).toThrow("managed by your organization");
  });
});


test("Gateway provider IDs cannot be created in direct config, but stale rows can be removed", () => {
  expect(() => validateUserProviderUpdate({ ipr_fixture: { options: { baseURL: "https://example.invalid" } } })).toThrow("managed by your organization");
  expect(() => validateUserEngineConfigText('{ "providers": { "IPR_fixture": {} } }')).toThrow("managed by your organization");
  expect(() => validateUserProviderUpdate({ ipr_fixture: null })).not.toThrow();
  expect(() => validateUserEngineConfigText('{ "permission": { "ipr_fixture": "deny" } }')).not.toThrow();
});
