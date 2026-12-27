import { expect, test } from "bun:test"
import type { UIMessage } from "ai"
import { replyModelLabel, replyModelProvider } from "../src/react-app/domains/session/sync/reply-model"

function reply(model: object): UIMessage {
  return { id: "reply", role: "assistant", parts: [], metadata: { engine: { replyModel: model } } }
}

test("direct provider replies use their provider mark", () => {
  const message = reply({ providerID: "anthropic", modelID: "claude-sonnet", name: "Claude Sonnet", resolved: true })
  expect(replyModelLabel(message)).toBe("Claude Sonnet")
  expect(replyModelProvider(message)).toBe("anthropic")
})

test("opaque gateway ids are neither labels nor provider monograms", () => {
  const message = reply({ providerID: "ipr_fixture", modelID: "gwm_fixture", resolved: true })
  expect(replyModelLabel(message)).toBeNull()
  expect(replyModelProvider(message)).toBeUndefined()
})

test("gateway requested identities fall back only to a catalog title", () => {
  const message = reply({ providerID: "ipr_fixture", modelID: "gwm_fixture" })
  const resolve = (model: { providerID: string; modelID: string }) =>
    model.providerID === "ipr_fixture" && model.modelID === "gwm_fixture" ? "GPT-6 Luna" : undefined
  expect(replyModelLabel(message, resolve)).toBe("GPT-6 Luna")
  expect(replyModelLabel(reply({ providerID: "ipr_fixture", modelID: "gwm_fixture", resolved: true }), resolve)).toBe("GPT-6 Luna")
  expect(replyModelLabel(message, () => "gwm_fixture")).toBeNull()
  expect(replyModelLabel(message, () => "ipr_fixture")).toBeNull()
  expect(replyModelProvider(message, replyModelLabel(message, resolve))).toBe("openai")
})

test.each([
  ["ipr_fixture", "Gemini 4 Neon", "google"],
  ["ipr_fixture", "GPT-6.2 Sol Fast", "openai"],
  ["ipr_fixture", "Claude Opus 5.5", "anthropic"],
  ["ipr_fixture", "Home Server model", undefined],
  ["lpr_fixture", "Claude Opus 5.5", "anthropic"],
  ["lpr_fixture", "Home Server model", undefined],
  ["12345678-abcd-4321-abcd-abcdefabcdef", "Gemini 4 Neon", "google"],
  ["12345678-abcd-4321-abcd-abcdefabcdef", "Home Server model", undefined],
])("opaque provider %s uses the maker of %s when known", (providerID, name, maker) => {
  const message = reply({ providerID, modelID: "gwm_fixture", name, resolved: true })
  expect(replyModelProvider(message)).toBe(maker)
})

test("an opaque provider can use a recognizable model id without a title", () => {
  expect(replyModelProvider(reply({ providerID: "lpr_fixture", modelID: "openai/gpt-6" }))).toBe("openai")
})

test("resolved identity wins over the requested catalog title", () => {
  expect(replyModelLabel(reply({ providerID: "openai", modelID: "gpt-6", name: "GPT-6", resolved: true }), () => "Other model")).toBe("GPT-6")
})

test("an opaque resolved name never leaks even without a gateway provider", () => {
  expect(replyModelLabel(reply({ modelID: "gwm_fixture", name: "ipr_fixture", resolved: true }))).toBeNull()
})

test("unresolved and missing metadata stay absent without a catalog match", () => {
  expect(replyModelLabel(reply({ providerID: "openai", modelID: "gpt-6" }))).toBeNull()
  expect(replyModelLabel(reply({}))).toBeNull()
})
