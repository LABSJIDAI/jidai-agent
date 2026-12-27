import { afterAll, afterEach, expect, mock, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import type { Root } from "react-dom/client";

const ownedDom = !GlobalRegistrator.isRegistered;
if (ownedDom) GlobalRegistrator.register({ url: "http://localhost/" });
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const { act, createElement } = await import("react");
const { createRoot } = await import("react-dom/client");
const { PlatformProvider, createDefaultPlatform } = await import("../src/react-app/kernel/platform");
const { MessageListProvider } = await import("../src/components/chat/message-list-provider");
const { MessageList } = await import("../src/components/chat/message-list");
const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
let root: Root | undefined;

afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  if (originalClipboard) Object.defineProperty(navigator, "clipboard", originalClipboard);
  else Reflect.deleteProperty(navigator, "clipboard");
});
afterAll(async () => { if (ownedDom) await GlobalRegistrator.unregister(); });

test("copying a reply writes the Markdown the agent wrote", async () => {
  const writeText = mock(async (_text: string) => {});
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root?.render(createElement(PlatformProvider, {
    value: createDefaultPlatform(),
    children: createElement(MessageListProvider, {
      workspaceId: "workspace_fixture", sessionId: "session_fixture",
      showThinking: true, developerMode: false, displaySuggestions: false, providerConnectedCount: 0,
      dispatchAction: () => {}, setPrompt: () => {}, onRevertToUserMessage: () => {}, onForkAtMessage: () => {}, onEditUserMessage: () => {},
      children: createElement(MessageList, {
        messages: [{ id: "a1", role: "assistant", parts: [{ type: "text", text: "**Bold** reply" }] }], status: "ready", activityStatus: "idle",
      }),
    }),
  })));
  await act(async () => { host.querySelector<HTMLButtonElement>('[data-testid="reply-actions"] [aria-label="Copy message"]')?.click(); });
  expect(writeText.mock.calls).toEqual([["**Bold** reply"]]);
});
