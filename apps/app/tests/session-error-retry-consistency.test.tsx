/** @jsxImportSource react */
import { afterAll, afterEach, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import type { UIMessage } from "ai";
import { GATEWAY_USAGE_LIMIT_MESSAGE } from "@jidai/types/den/gateway-usage-limits";
import { interruptedTaskRecoveryPrompt, presentEngineSessionError, type EngineSessionErrorKind } from "../src/react-app/domains/session/sync/session-error";
import { createSessionErrorUIMessage } from "../src/react-app/domains/session/sync/usechat-adapter";

GlobalRegistrator.register({ url: "https://web.example/" });
const previousAct = Reflect.get(globalThis, "IS_REACT_ACT_ENVIRONMENT");
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const { createRoot } = await import("react-dom/client");
const { MemoryRouter } = await import("react-router");
const { TooltipProvider } = await import("../src/components/ui/tooltip");
const { PlatformProvider, createDefaultPlatform } = await import("../src/react-app/kernel/platform");
const { MessageListProvider } = await import("../src/components/chat/message-list-provider");
const { MessageList } = await import("../src/components/chat/message-list");
const { SessionErrorCard } = await import("../src/react-app/domains/session/surface/session-error-card");
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
const platform = createDefaultPlatform();
const noop = () => {};
let mounted: { root: Root; container: HTMLElement } | null = null;

afterEach(async () => {
  if (!mounted) return;
  const { root, container } = mounted;
  await act(async () => root.unmount());
  container.remove();
  mounted = null;
});
afterAll(() => {
  queryClient.clear();
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", previousAct);
  GlobalRegistrator.unregister();
});

async function render(children: ReactNode) {
  if (!mounted) {
    const container = document.createElement("div");
    document.body.append(container);
    mounted = { root: createRoot(container), container };
  }
  const { root, container } = mounted;
  await act(async () => root.render(<MemoryRouter><QueryClientProvider client={queryClient}>
    <PlatformProvider value={platform}><TooltipProvider>{children}</TooltipProvider></PlatformProvider>
  </QueryClientProvider></MemoryRouter>));
  return container;
}

const userMessage: UIMessage = { id: "user-1", role: "user", parts: [{ type: "text", text: "Continue my task" }] };

function transcript(messages: UIMessage[], options: {
  readOnly?: boolean; status?: "ready" | "streaming" | "retrying"; onResume?: (prompt: string) => void;
} = {}) {
  return <MessageListProvider workspaceId="workspace_fixture" sessionId="session_fixture"
    readOnly={options.readOnly} showThinking developerMode={false} displaySuggestions={false} providerConnectedCount={0}
    dispatchAction={noop} setPrompt={noop} onRevertToUserMessage={noop} onEditUserMessage={noop}
    onMcpReconnect={async () => "connected"} onMcpReopenAuthorization={async () => {}} onResumeInterrupted={options.onResume ?? noop}>
    <MessageList messages={[userMessage, ...messages]} status={options.status ?? "ready"} />
  </MessageListProvider>;
}

function named(name: string, message?: string) { return { name, data: { message } }; }
function apiError(statusCode: number, message?: string, responseBody?: string) {
  return { name: "APIError", data: { statusCode, message, responseBody } };
}
function gatewayError(code: string, message: string) {
  return apiError(403, "Provider request rejected", JSON.stringify({ error: { source: "jidai_gateway", code, message } }));
}
const fixtures = {
  "aborted": [named("MessageAbortedError"), "status"],
  "provider-timeout": [named("TimeoutError"), "status"],
  "provider-incomplete": ["stream idle timeout", "status"],
  "provider-unavailable": [apiError(503), "alert", "Change model"],
  "provider-access-denied": [apiError(403), "alert", "Change model"],
  "provider-credentials": [apiError(401, "api_key_expired"), "alert", "Connect"],
  "rate-limited": [apiError(429), "alert", "Change model"],
  "gateway-usage-limit": [GATEWAY_USAGE_LIMIT_MESSAGE, "alert", "Change model"],
  "conversation-too-long": [named("ContextOverflowError"), "alert", "Change model"],
  "output-invalid": [named("StructuredOutputError"), "alert"],
  "output-limit": [named("MessageOutputLengthError"), "alert"],
  "attachment-unsupported": ["File part media type image/example is not supported", "alert", "Change model"],
  "network-unavailable": [apiError(503, "fetch failed"), "alert"],
  "provider-unreachable": ["connect ECONNREFUSED 192.0.2.10", "alert", "Change model"],
  "provider-connection-dropped": ["socket hang up", "alert"],
  "model-unavailable": ["Model unavailable: fixture", "alert", "Change model"],
  "workspace-unavailable": ["jidai:desktop ECONNREFUSED 127.0.0.1", "alert"],
  "free-model-limit": [apiError(429, "FreeUsageLimitError"), "alert", "Connect"],
  "disk-full": ["ENOSPC", "alert"],
  "database-error": ["SQLITE_IOERR", "alert"],
  "gateway-auth-required": [{ code: "jidai_auth_required" }, "alert", "Connect"],
  "sandbox-trial-ended": [gatewayError("sandbox_trial_ended", "Trial ended"), "alert", "Change model"],
  "gateway-provider-authentication-failed": [gatewayError("provider_authentication_failed", "Ask an admin to replace the credential."), "alert", "Change model"],
  "gateway-provider-permission-denied": [gatewayError("provider_permission_denied", "Ask an admin to review your access."), "alert", "Change model"],
  "gateway-selection-required": [{ code: "gateway_selection_required" }, "alert", "Choose group and credential set"],
  "session-group-assignment": [named("SessionGroupAssignmentError"), "alert"],
  "config-invalid": [named("ConfigInvalidError"), "alert"],
  "generic": ["Your computer went offline before the task finished.", "alert"],
} as const satisfies Record<EngineSessionErrorKind, readonly [error: unknown, role: "alert" | "status", action?: string]>;

const selector = '[data-testid="session-error-resume"]';
for (const [kind, fixture] of Object.entries(fixtures)) {
  test(`${kind} keeps its retry policy, severity, and remediation`, async () => {
    const [error, role, action] = fixture;
    const display = presentEngineSessionError(error);
    expect(display.kind).toBe(kind);
    const resendOnly = kind === "session-group-assignment";
    expect(display.recoveryPrompt).toBe(resendOnly ? null : interruptedTaskRecoveryPrompt);
    const resumed: string[] = [];
    const container = await render(transcript([createSessionErrorUIMessage("turn", display)], { onResume: (prompt) => resumed.push(prompt) }));
    expect(container.querySelector(`[role="${role}"]`)?.textContent).toBe(display.title);
    expect(Boolean(container.querySelector('[data-testid="session-error-interrupted"]'))).toBe(role === "status");
    if (display.description && (role === "alert" || kind === "provider-incomplete")) {
      expect(container.textContent).toContain(display.description);
    }
    const retries = container.querySelectorAll<HTMLButtonElement>(selector);
    if (action) {
      const transient = ["rate-limited", "provider-unavailable", "provider-unreachable"].includes(kind);
      const actions = [...container.querySelectorAll("button")].map((button) => button.textContent).filter((text) => text === action || text === "Retry");
      expect(actions).toEqual(resendOnly ? [action] : transient ? ["Retry", action] : [action, "Retry"]);
    }
    expect(retries).toHaveLength(resendOnly ? 0 : 1);
    await act(async () => retries[0]?.click());
    expect(resumed).toEqual(resendOnly ? [] : [interruptedTaskRecoveryPrompt]);
  });
}

test("restored transcript errors can retry, but not while active, historical, or read-only", async () => {
  const legacy = createSessionErrorUIMessage("turn", { ...presentEngineSessionError(GATEWAY_USAGE_LIMIT_MESSAGE), recoveryPrompt: null });
  const later: UIMessage = { ...userMessage, id: "user-2" };
  const container = await render(transcript([legacy]));
  expect(container.querySelector(selector)).not.toBeNull();
  const notice: UIMessage = { id: "notice-1", role: "system", parts: [{ type: "text", text: "Background task updated",
    providerMetadata: { engine: { backgroundShell: { shellId: "sh_fixture", command: "echo ready", outcome: "finished", exit: 0 } } } }] };
  await render(transcript([legacy, notice]));
  expect(container.textContent).toContain("Background task finished");
  expect(container.querySelector(selector)).not.toBeNull();
  for (const view of [transcript([legacy], { status: "streaming" }), transcript([legacy], { status: "retrying" }), transcript([legacy], { readOnly: true }), transcript([legacy, later])]) {
    await render(view);
    expect(container.querySelector(selector)).toBeNull();
  }
});

test("an unsent-message card retries its saved send and still offers remediation", async () => {
  let retries = 0;
  let pickerOpened = false;
  let dismissed = 0;
  const card = (onRetry?: () => void) => <SessionErrorCard error={{ message: "gateway_selection_required" }} developerMode={false}
    onDismiss={() => { dismissed++; }} onRetry={onRetry} dispatchAction={noop} onOpenModelPicker={() => { pickerOpened = true; }} />;
  const container = await render(card(() => { retries++; }));
  expect(container.querySelector('[role="alert"]')?.textContent).toBe("Choose a Gateway model group and credential set");
  await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="session-error-gateway-selection"]')?.click());
  expect(pickerOpened).toBe(true);
  expect(dismissed).toBe(0);
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Retry sending"]')?.click());
  expect(retries).toBe(1);
  await render(card());
  expect(container.querySelector(selector)).toBeNull();
  await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="session-error-gateway-selection"]')?.click());
  expect(dismissed).toBe(1);
});

test("legacy gateway selection copy gets remediation even when metadata says generic", async () => {
  const baseline = presentEngineSessionError("A task stopped.");
  const failure = createSessionErrorUIMessage("turn", { ...baseline, title: "HTTP 409: gateway_selection_required" });
  const container = await render(transcript([failure]));
  expect(container.querySelector('[data-testid="session-error-gateway-selection"]')?.textContent).toBe("Choose group and credential set");
  expect(container.querySelector(selector)).not.toBeNull();
});
