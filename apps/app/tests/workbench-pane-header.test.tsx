/** @jsxImportSource react */
import { afterAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act } from "react";
import { createRoot } from "react-dom/client";

const ownsDom = typeof window === "undefined";
if (ownsDom) GlobalRegistrator.register({ url: "http://localhost/" });
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
afterAll(async () => { if (ownsDom) await GlobalRegistrator.unregister(); });
const { WorkbenchPaneHeader } = await import("../src/react-app/domains/session/chat/workbench-pane-header");

test("long side-pane titles shrink without squeezing the actions", async () => {
  const title = "A long conversation title ".repeat(12).trim();
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => root.render(<WorkbenchPaneHeader pane="secondary" session={{ sessionId: "side", title }}
      workspaceTitle="Research workspace" showWorkspace focused
      onFocus={() => {}} onClose={() => {}} onExpand={() => {}} />));
    const header = container.querySelector("[data-workbench-pane-header=secondary]")!;
    const titleText = header.querySelector(`[title="${title}"]`)!;
    expect(titleText.classList.contains("truncate")).toBe(true);
    expect(titleText.classList.contains("min-w-0")).toBe(true);
    expect(header.firstElementChild?.classList.contains("overflow-hidden")).toBe(true);
    const badge = [...header.querySelectorAll("span")].find((span) => span.textContent === "Research workspace");
    expect(badge?.classList.contains("max-w-[35%]")).toBe(true);
    expect(badge?.classList.contains("shrink-0")).toBe(true);
    expect(header.lastElementChild?.classList.contains("shrink-0")).toBe(true);
    expect(header.lastElementChild?.querySelectorAll("button")).toHaveLength(2);
  } finally {
    await act(async () => root.unmount());
  }
});
