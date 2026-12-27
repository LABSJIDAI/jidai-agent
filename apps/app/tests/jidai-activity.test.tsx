import { afterAll, afterEach, describe, expect, test } from "bun:test"
import { GlobalRegistrator } from "@happy-dom/global-registrator"
import { act, createElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import type { DynamicToolUIPart, UIMessage } from "ai"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"

import { jidaiNativeFailure, jidaiNativeSentence } from "../src/lib/jidai-native-activity"

GlobalRegistrator.register({ url: "https://web.example/" })
const previousAct = Reflect.get(globalThis, "IS_REACT_ACT_ENVIRONMENT")
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true)
afterAll(() => {
  queryClient.clear()
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", previousAct)
  GlobalRegistrator.unregister()
})

const { PlatformProvider, createDefaultPlatform } = await import("../src/react-app/kernel/platform")
const { MessageListProvider } = await import("../src/components/chat/message-list-provider")
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })
const { MessageList } = await import("../src/components/chat/message-list")

function native(toolName: string, input: Record<string, unknown>, output?: unknown): DynamicToolUIPart {
  return output === undefined
    ? { type: "dynamic-tool", toolName, toolCallId: `call_${toolName}_${JSON.stringify(input).length}`, state: "input-available", input }
    : { type: "dynamic-tool", toolName, toolCallId: `call_${toolName}_${JSON.stringify(input).length}`, state: "output-available", input, output }
}

describe("Jidai's own app tools read as sentences", () => {
  test("queries and commands name what the person sees, never affordance or group ids", () => {
    const search = native("jidai_query", { id: "session.search", args: { query: "quarterly plan" } }, { results: [] })
    expect(jidaiNativeSentence(search)?.past).toBe("Searched your conversations for “quarterly plan”")
    const read = native("jidai_query", { id: "session.read", args: { sessionId: "ses_8f2kq0aa" } }, { title: "Quarterly plan", messages: [] })
    expect(jidaiNativeSentence(read)?.past).toBe("Read “Quarterly plan”")
    const move = native("jidai_execute", { id: "session.group.move", args: { sessionId: "ses_8f2kq0aa", groupId: "grp_8f2kq0aa" } },
      { ok: true, sessionId: "ses_8f2kq0aa", title: "Quarterly plan", groupId: "grp_8f2kq0aa", label: "Done" })
    expect(jidaiNativeSentence(move)?.past).toBe("Moved “Quarterly plan” to “Done”")
    const running = native("jidai_execute", { id: "session.group.move", args: { sessionId: "ses_8f2kq0aa", groupId: "grp_8f2kq0aa" } })
    expect(jidaiNativeSentence(running)?.present).toBe("Moving a conversation to another group")
    for (const part of [search, read, move, running]) {
      const sentence = jidaiNativeSentence(part)
      expect(`${sentence?.present} ${sentence?.past} ${sentence?.failure}`).not.toMatch(/ses_|grp_|session\.|jidai_/)
    }
    expect(jidaiNativeSentence(native("jidai_query", { id: "workspace.list" }, {}))?.past).toBe("Looked up workspace list")
  })

  test("a command whose result says it did not happen is a failure", () => {
    const refused = native("jidai_execute", { id: "session.group.remove", args: { groupId: "Done" } }, { ok: false, error: "Unknown group Done" })
    expect(jidaiNativeFailure(refused)).toBe("Unknown group Done")
    expect(jidaiNativeFailure(native("jidai_execute", { id: "session.group.create", args: { label: "Done" } }, { ok: true, label: "Done", created: true }))).toBeNull()
  })
})

let mounted: { root: Root; container: HTMLElement } | null = null
afterEach(async () => {
  if (!mounted) return
  const { root, container } = mounted
  await act(async () => root.unmount())
  container.remove()
  mounted = null
})

async function render(parts: UIMessage["parts"]) {
  const created = Date.UTC(2026, 9, 27, 12)
  const messages: UIMessage[] = [
    { id: "user_1", role: "user", parts: [{ type: "text", text: "Tidy my conversations." }], metadata: { engine: { created } } },
    { id: "reply_1", role: "assistant", parts: [...parts, { type: "text", text: "Done." }], metadata: { engine: { created: created + 100, completed: created + 3_100 } } },
  ]
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  mounted = { root, container }
  await act(async () => root.render(createElement(QueryClientProvider, { client: queryClient,
    children: createElement(PlatformProvider, {
    value: createDefaultPlatform(),
    children: createElement(MessageListProvider, {
      workspaceId: "workspace_fixture", sessionId: "session_fixture",
      showThinking: false, developerMode: false, displaySuggestions: false, providerConnectedCount: 1,
      dispatchAction: () => {}, setPrompt: () => {}, onRevertToUserMessage: () => {},
      onForkAtMessage: () => {}, onEditUserMessage: () => {},
      onMcpReconnect: async () => { throw new Error("Unexpected reconnect") },
      onMcpReopenAuthorization: async () => {},
      children: createElement(MessageList, { messages, status: "ready", activityStatus: "idle" }),
    }),
  }), })))
  return container
}

const context = native("jidai_context", {}, { affordances: [{ id: "session.search" }] })
const search = native("jidai_query", { id: "session.search", args: { query: "plan" } }, { results: [] })
const discovery = native("jidai-cloud_search_capabilities", { query: "people" }, { matches: [{ name: "getOrg" }] })
const create = native("jidai_execute", { id: "session.group.create", args: { label: "Done" } }, { ok: true, groupId: "grp_8f2kq0aa", label: "Done", created: true })

describe("the turn's rail", () => {
  test("a clean turn folds; catalog lookups (app context, Cloud search) are not steps; Jidai rows carry its mark", async () => {
    const container = await render([context, discovery, search, create])
    const rail = container.querySelector<HTMLElement>('[data-testid="completed-work-rail"]')
    expect(rail?.getAttribute("aria-label")).toBe("Took 3s, 2 steps. Show steps")
    await act(async () => rail?.click())
    const rows = [...container.querySelectorAll("[data-capability-call]")].map((row) => row.textContent)
    expect(rows).toEqual(["Searched your conversations for “plan”", "Created the “Done” group"])
    expect(container.querySelectorAll('[data-capability-call] [data-connector-icon="jidai"]')).toHaveLength(2)
    expect(container.textContent).not.toMatch(/jidai_|session\.group|grp_|Used context|Searched your connections/)
  })

  test("native Cloud actions keep Plan guidance and hide raw errors in expanded activity", async () => {
    const refuse: DynamicToolUIPart = { ...native("execute_capability", {}), state: "output-error", errorText: "Plan is read-only. Switch to Build to make changes." }
    const unavailable: DynamicToolUIPart = { ...native("read_app", { title: "Team tracker" }), state: "output-error", errorText: '{"error":"internal_fixture"}' }
    const container = await render([refuse, unavailable])
    const rail = container.querySelector<HTMLElement>('[data-testid="completed-work-rail"]')
    await act(async () => rail?.click())
    expect(container.textContent).toContain("Couldn't run the action")
    expect(container.textContent).toContain("Plan is read-only. Switch to Build to make changes.")
    expect(container.textContent).toContain("Couldn't read “Team tracker”")
    expect(container.textContent).not.toContain("internal_fixture")
  })

  test("an answered turn with a refused command folds and shows it inline when opened", async () => {
    const refused = native("jidai_execute", { id: "session.group.remove", args: { groupId: "Done" } }, { ok: false, error: "Unknown group Done" })
    const container = await render([search, refused])
    const rail = container.querySelector<HTMLElement>('[data-testid="completed-work-rail"]')
    await act(async () => rail?.click())
    const failed = [...container.querySelectorAll("[data-capability-call]")].find((row) => row.textContent?.includes("Couldn't remove"))
    expect(failed?.textContent).toContain("Unknown group Done")
    expect(failed?.querySelector('[data-text-step-tone="failed"]')).not.toBeNull()
    expect(failed?.querySelector(".text-red-11")).toBeNull()
    expect(failed?.querySelector('[data-testid="tool-details-toggle"]')).not.toBeNull()
  })
})
