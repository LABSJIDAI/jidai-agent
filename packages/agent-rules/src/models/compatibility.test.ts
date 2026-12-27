import assert from "node:assert/strict"
import test from "node:test"
import { catalogThinkingBlockBinding, modelCompatibility } from "./compatibility.ts"

const anthropic = "@opencode/ai/providers/anthropic"
const openaiCompatible = "@opencode/ai/providers/openai-compatible"

function fixtureModel(config: Record<string, unknown>, id = "fixture-model") {
  return { id, config, name: "Fixture", upstreamModelId: null, modelGroupName: null, credentialSetName: null }
}

test("managed OpenAI-compatible Claude cache defaults do not use the canonical id", () => {
  assert.deepEqual(modelCompatibility({ id: "ANTHROPIC/model" }, "fixture-model", openaiCompatible), { cacheFormat: "anthropic" })
  assert.deepEqual(modelCompatibility({ id: "fixture-model", compatibility: { streamUsage: false } }, "Claude-alias", openaiCompatible),
    { streamUsage: false, cacheFormat: "anthropic" })
  assert.deepEqual(modelCompatibility({ id: "claude-fable-5-2", compatibility: { cacheFormat: "openai" } }, "fixture-model", openaiCompatible),
    { cacheFormat: "openai" })
  assert.equal(modelCompatibility({ canonical_model_id: "claude-fable-5-2" }, "fixture-model", openaiCompatible), undefined)
})

test("catalog binding uses the upstream id first and only publishes booleans on Anthropic", () => {
  const canonical = { canonical_model_id: "claude-fable-5-2" }
  assert.equal(catalogThinkingBlockBinding(canonical, "anthropic", " claude-opus-5 "), undefined)
  assert.equal(catalogThinkingBlockBinding(canonical, "anthropic", " "), true)
  assert.equal(catalogThinkingBlockBinding({ id: " claude-fable-5-2 " }, "anthropic"), true)
  assert.equal(catalogThinkingBlockBinding({ ...canonical, compatibility: { supportsThinkingBlockBinding: false } }, "anthropic"), false)
  assert.equal(catalogThinkingBlockBinding({ ...canonical, compatibility: { supportsThinkingBlockBinding: "true" } }, "anthropic"), undefined)
  assert.equal(catalogThinkingBlockBinding({ ...canonical, compatibility: { supportsThinkingBlockBinding: true } }, "openai"), undefined)
})
