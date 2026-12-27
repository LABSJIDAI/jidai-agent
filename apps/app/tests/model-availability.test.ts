import { expect, test } from "bun:test";
import { computeModelAvailability, createUnavailableConfirmationGate } from "../src/react-app/domains/session/surface/model-availability";

const old = { providerID: "anthropic", modelID: "claude-opus" };
const sonnet = { providerID: "anthropic", modelID: "claude-sonnet" };

test("a model is missing only once the engine's list has arrived", () => {
  const ready = { workspaceReady: true, loading: false };
  expect(computeModelAvailability(old, { ...ready, providerList: { all: [], connected: [], default: {} } })).toEqual({ status: "unavailable", reason: "model_missing" });
  expect(computeModelAvailability(old, { ...ready, providerList: null })).toEqual({ status: "pending" });
});

test("a mature catalog gap neither spins a timer nor hides another model's deadline", () => {
  let now = 0;
  const gate = createUnavailableConfirmationGate({ now: () => now, confirmMs: 1200 });
  gate.confirm(old, { status: "unavailable", reason: "model_missing" });
  now = 1300;
  expect(gate.nextRecheckDelay()).toBeNull();
  gate.confirm(sonnet, { status: "unavailable", reason: "model_missing" });
  expect(gate.nextRecheckDelay()).toBe(1200);
});
