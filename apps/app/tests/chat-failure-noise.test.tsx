import { afterAll, afterEach, describe, expect, test } from "bun:test"
import { GlobalRegistrator } from "@happy-dom/global-registrator"
import { act, createElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import type { UIMessage } from "ai"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { presentEngineSessionError, UNEXPECTED_STOP_TITLE } from "../src/react-app/domains/session/sync/session-error"
import { createSessionErrorUIMessage } from "../src/react-app/domains/session/sync/usechat-adapter"

GlobalRegistrator.register({ url: "https://web.example/" })
const previousAct = Reflect.get(globalThis, "IS_REACT_ACT_ENVIRONMENT")
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true)
const { PlatformProvider, createDefaultPlatform } = await import("../src/react-app/kernel/platform")
const { MessageListProvider } = await import("../src/components/chat/message-list-provider")
const { MessageList } = await import("../src/components/chat/message-list")
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
let mounted: { root: Root; container: HTMLElement } | null = null

afterEach(async () => {
  if (!mounted) return
  const { root, container } = mounted
  await act(async () => root.unmount())
  container.remove()
  mounted = null
})
afterAll(() => {
  queryClient.clear()
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", previousAct)
  GlobalRegistrator.unregister()
})

async function render(messages: UIMessage[], status: "ready" | "streaming" = "ready") {
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  mounted = { root, container }
  await act(async () => root.render(createElement(QueryClientProvider, { client: queryClient,
    children: createElement(PlatformProvider, {
      value: createDefaultPlatform(),
      children: createElement(MessageListProvider, {
        workspaceId: "workspace_fixture", sessionId: "session_fixture",
        showThinking: true, developerMode: false, displaySuggestions: false, providerConnectedCount: 0,
        dispatchAction: () => {}, setPrompt: () => {}, onRevertToUserMessage: () => {},
        onForkAtMessage: () => {}, onEditUserMessage: () => {},
        onMcpReconnect: async () => {}, onMcpReopenAuthorization: async () => {}, onResumeInterrupted: () => {},
        children: createElement(MessageList, { messages, status }),
      }),
    }) })))
  return container
}

type Part = UIMessage["parts"][number]

function call(id: string, capability: string | null) {
  return { type: "dynamic-tool" as const, toolName: capability ? "execute_capability" : "desktop", toolCallId: id, input: capability ? { name: capability } : {},
    callProviderMetadata: { engine: { partId: id }, jidai: { toolStartedAt: 1_000 } } }
}

function failedCall(id: string, capability: string | null, error = ""): Part {
  return { ...call(id, capability), state: "output-error", errorText: error }
}

const request: UIMessage = { id: "user-1", role: "user", metadata: { engine: { created: 500, completed: 500 } }, parts: [{ type: "text", text: "Check the ad accounts" }] }

function turn(parts: Part[], error: string | null = null): UIMessage[] {
  const reply: UIMessage = { id: "reply-1", role: "assistant", metadata: { engine: { created: 1_000, completed: 61_000 } }, parts }
  return error === null ? [request, reply]
    : [request, reply, createSessionErrorUIMessage("reply-1", presentEngineSessionError({ name: "UnknownError", message: error }), { created: 61_000 })]
}

describe("failed steps the agent recovered from", () => {
  test("fold into the finished turn without a failure count on its summary line", async () => {
    const container = await render(turn([
      failedCall("call-1", "posthog:exec"),
      failedCall("call-2", "linkedin:ads"),
      failedCall("call-3", "reddit:ads"),
      { type: "text", text: "PostHog shows a flat week. The ad accounts weren't reachable, so I left them unchanged." },
    ]))
    const rail = container.querySelector('[data-testid="completed-work-rail"]')
    expect(rail?.textContent).toContain("Took 1m")
    expect(rail?.textContent).not.toContain("failed")
    expect(container.querySelector("[data-live-steps]")).toBeNull()
    expect(container.textContent).toContain("PostHog shows a flat week.")
  })

  test("stay open when the turn ended without an answer", async () => {
    const container = await render(turn([failedCall("call-1", "posthog:exec"), failedCall("call-2", "linkedin:ads")], "API Error: Stream idle timeout - no chunks received"))
    expect(container.querySelector("[data-live-steps]")).not.toBeNull()
    expect(container.textContent).toContain("The model response was interrupted")
    expect(container.textContent).not.toContain("API Error")
  })
})

describe("failed steps while the turn runs", () => {
  test("appear in place as they happen, with no summary line", async () => {
    const container = await render([request, { id: "reply-1", role: "assistant", metadata: { engine: { created: 1_000 } }, parts: [
      failedCall("call-1", "linkedin:ads"), { ...call("call-2", "reddit:ads"), state: "input-available" },
    ] }], "streaming")
    expect(container.querySelector('[data-testid="completed-work-rail"]')).toBeNull()
    expect(container.querySelectorAll("[data-capability-call]").length).toBe(2)
    expect(container.textContent).not.toContain("This step failed")
  })
})

describe("repeated failures", () => {
  test("show once with a count and no filler reason", async () => {
    const container = await render(turn([
      failedCall("call-1", null), failedCall("call-2", null), failedCall("call-3", null),
    ], "The run stopped"))
    const rows = container.querySelectorAll("[data-capability-call]")
    expect(rows.length).toBe(1)
    expect(rows[0]?.querySelector("[data-capability-repeat]")?.textContent).toBe("3 times")
    expect(container.textContent).not.toContain("This step failed")
    expect(rows[0]?.querySelector('[data-testid="tool-details-toggle"]')).toBeNull()
  })

  test("with different causes stay separate", async () => {
    const container = await render(turn([
      failedCall("call-1", "desktop:run", "Timed out"), failedCall("call-2", "desktop:run", "Permission denied"),
    ], "The run stopped"))
    const rows = container.querySelectorAll("[data-capability-call]")
    expect(rows.length).toBe(2)
    expect(rows[0]?.querySelector('[data-testid="tool-details-toggle"]')).not.toBeNull()
  })
})

describe("session errors", () => {
  test("a stalled stream is an interrupted response the person can retry", () => {
    const presentation = presentEngineSessionError({ name: "APIError", data: { message: "API Error: Stream idle timeout - no chunks received" } })
    expect(presentation.kind).toBe("provider-incomplete")
    expect(presentation.title).toBe("The model response was interrupted")
    expect(presentation.recoveryPrompt).not.toBeNull()
    expect(presentation.technicalDetails).toContain("Stream idle timeout")
  })

  test("raw provider text never becomes the title", () => {
    for (const message of ["Error: upstream returned {\"code\":\"weird\"}", "INTERNAL_PROVIDER_FAULT while decoding", "ZodError: expected string"]) {
      const presentation = presentEngineSessionError({ name: "UnknownError", message })
      expect(presentation.title).toBe(UNEXPECTED_STOP_TITLE)
      expect(presentation.recoveryPrompt).not.toBeNull()
      expect(presentation.technicalDetails).toContain(message.slice(0, 20))
    }
  })

  test("a readable message keeps its own words", () => {
    const presentation = presentEngineSessionError({ name: "RemoteTaskError", message: "Your computer went offline before the task finished." })
    expect(presentation.title).toBe("Your computer went offline before the task finished.")
  })

  test("the transcript shows Retry for a stalled stream", async () => {
    const error = createSessionErrorUIMessage("turn-1", presentEngineSessionError({ name: "APIError", data: { message: "API Error: Stream idle timeout - no chunks received" } }))
    const container = await render([{ id: "user-1", role: "user", parts: [{ type: "text", text: "Hi" }] }, error])
    expect(container.querySelector('[data-testid="session-error-resume"]')).not.toBeNull()
    expect(container.textContent).not.toContain("API Error")
  })
})
