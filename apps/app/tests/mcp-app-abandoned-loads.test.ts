import { afterEach, expect, test } from "bun:test"

import { createJidaiServerClient, type JidaiMcpAppResource, type JidaiServerClient } from "../src/app/lib/jidai-server"
import { createMcpAppActions } from "../src/components/chat/mcp-app-origin"

const app = { launchId: "launch", serverName: "server", toolName: "open_app", resourceUri: "ui://server/app" } as JidaiMcpAppResource

type Call = {
  payload: { approved?: boolean; checkOnly?: boolean }
  options?: { signal?: AbortSignal }
  finish: () => void
}

function createActions() {
  const calls: Call[] = []
  const client = {
    callMcpAppTool: (_workspaceId: string, payload: Call["payload"], options?: Call["options"]) => new Promise((resolve, reject) => {
      calls.push({ payload, options, finish: () => resolve({ content: [] }) })
      options?.signal?.addEventListener("abort", () => reject(new Error("Request timed out.")), { once: true })
    }),
  } as unknown as JidaiServerClient
  return { calls, actions: createMcpAppActions({ client, workspaceId: "workspace", sessionId: null, readOnly: false }, app) }
}

test("closing an App cancels the read it was waiting on", async () => {
  const { calls, actions } = createActions()
  const read = actions.callTool("list_workers")
  expect(calls[0]?.options?.signal?.aborted).toBe(false)

  actions.dispose()
  expect(calls[0]?.options?.signal?.aborted).toBe(true)
  await expect(read).rejects.toThrow("closed or changed")
})

test("closing an App cancels its check for a kept result", async () => {
  const { calls, actions } = createActions()
  const check = actions.checkRead("list_workers")
  expect(calls[0]?.payload.checkOnly).toBe(true)

  actions.dispose()
  expect(calls[0]?.options?.signal?.aborted).toBe(true)
  await expect(check).rejects.toThrow("closed or changed")
})

test("closing an App never cancels something the person clicked", async () => {
  const { calls, actions } = createActions()
  const clicked = actions.callTool("delete_worker", {}, true)
  expect(calls[0]?.payload.approved).toBe(true)
  expect(calls[0]?.options).toBeUndefined()

  actions.dispose()
  calls[0]?.finish()
  // The App is gone, so its answer goes nowhere, but the request ran to the end.
  await expect(clicked).rejects.toThrow("closed or changed")
})

const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })

test("a cancelled App call drops its network request", async () => {
  let requestSignal: AbortSignal | null | undefined
  globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    requestSignal = init?.signal
    init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true })
  })) as typeof fetch
  const client = createJidaiServerClient({ baseUrl: "http://127.0.0.1:8787", token: "token" })
  const controller = new AbortController()

  const call = client.callMcpAppTool("workspace", { serverName: "server", name: "list_workers", resourceUri: app.resourceUri }, { signal: controller.signal })
  expect(requestSignal?.aborted).toBe(false)

  controller.abort()
  expect(requestSignal?.aborted).toBe(true)
  await expect(call).rejects.toThrow()
})
