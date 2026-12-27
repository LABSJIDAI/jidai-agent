import { afterAll, beforeAll, expect, jest, mock, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act } from "react";

import type { SidebarContextValue } from "../src/react-app/domains/session/sidebar/app-sidebar-provider";
import { sidebarRowPaddingInlineStart } from "../src/react-app/domains/session/sidebar/sidebar-lane-metrics";
import { sessionNumberShortcutTargetKey } from "../src/react-app/shell/session-number-shortcuts";

const ownsDom = !GlobalRegistrator.isRegistered && typeof document === "undefined";
const actEnvironment = Reflect.get(globalThis, "IS_REACT_ACT_ENVIRONMENT");
beforeAll(() => {
  if (ownsDom) GlobalRegistrator.register({ url: "http://localhost/" });
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});
afterAll(async () => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", actEnvironment);
  if (ownsDom) await GlobalRegistrator.unregister();
});

const session = { id: "fixture-chat", title: "Fixture conversation" };
const workspaceId = "fixture-workspace";
const noop = () => {};

const layouts = [
  { layout: "list", os: "macos", shortcutWidth: "w-8" },
  { layout: "list", os: "windows", shortcutWidth: "w-11" },
  { layout: "feed", os: "macos", shortcutWidth: "w-8" },
  { layout: "feed", os: "windows", shortcutWidth: "w-11" },
] as const;

function createSidebarContext(os: SidebarContextValue["sessionNumberShortcutOs"], open = noop) {
  return {
    selectedWorkspaceId: workspaceId,
    selectedSessionId: null,
    developerMode: false,
    newTaskDisabled: false,
    workspaceConnectionStateById: {},
    onSelectWorkspace: noop,
    onOpenSession: open,
    onCreateTaskInWorkspace: noop,
    onCreateSplitTaskInWorkspace: noop,
    onOpenRenameWorkspace: noop,
    onRevealWorkspace: noop,
    onForgetWorkspace: noop,
    isSessionArchived: () => false,
    expandWorkspace: noop,
    toggleWorkspaceExpanded: noop,
    expandedWorkspaceIds: new Set<string>(),
    sessionNumberShortcutOs: os,
    sessionNumberShortcutByTarget: new Map<string, number>(),
  } satisfies SidebarContextValue;
}

test.each(["list", "feed"])("%s shows a failed chat until the next run", async (layout) => {
  const { createRoot } = await import("react-dom/client");
  const { SessionMenuItem } = await import("../src/react-app/domains/session/sidebar/app-sidebar");
  const { SidebarContext } = await import("../src/react-app/domains/session/sidebar/app-sidebar-provider");
  const { useSessionActivityStore, getSessionActivityStatusLabel } = await import("../src/react-app/domains/session/status/session-activity-store");
  const { createDefaultPlatform, PlatformProvider } = await import("../src/react-app/kernel/platform");
  const activity = useSessionActivityStore.getState();
  const context = createSidebarContext("macos");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const platform = createDefaultPlatform();
  const render = () => act(async () => root.render(
    <PlatformProvider value={platform}>
      <SidebarContext.Provider value={{ ...context, sessionStatusById: useSessionActivityStore.getState().statusesByWorkspaceId[workspaceId] }}>
        <ul><SessionMenuItem session={session} workspaceId={workspaceId} workspaceName="Fixture"
          feedRow={layout === "feed" ? { subtitle: "Latest activity" } : undefined} /></ul>
      </SidebarContext.Provider>
    </PlatformProvider>,
  ));
  try {
    activity.setError(workspaceId, session.id);
    activity.setRunStatus(workspaceId, session.id, "idle");
    await render();
    const row = container.querySelector(`button[data-session-row-layout="${layout}"]`);
    expect(row?.querySelector("[data-session-error-indicator]")?.classList.contains("bg-destructive")).toBe(true);
    expect(row?.getAttribute("aria-label")).toContain(getSessionActivityStatusLabel("error"));
    for (const status of ["busy", "idle"]) {
      await act(async () => activity.setRunStatus(workspaceId, session.id, status));
      await render();
      expect(container.querySelector("[data-session-error-indicator]")).toBeNull();
      expect(row?.getAttribute("aria-label")).not.toContain(getSessionActivityStatusLabel("error"));
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
    useSessionActivityStore.setState(activity, true);
  }
});

test.each(layouts)("$layout ($os) shows the number shortcut in its slot", async ({ layout, os, shortcutWidth }) => {
  const { createRoot } = await import("react-dom/client");
  const { SessionMenuItem } = await import("../src/react-app/domains/session/sidebar/app-sidebar");
  const { SidebarContext } = await import("../src/react-app/domains/session/sidebar/app-sidebar-provider");
  const { createDefaultPlatform, PlatformProvider } = await import("../src/react-app/kernel/platform");
  const context = {
    ...createSidebarContext(os),
    onArchiveSession: noop,
    sessionNumberShortcutByTarget: new Map([[sessionNumberShortcutTargetKey(workspaceId, session.id), 1]]),
  } satisfies SidebarContextValue;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(
      <PlatformProvider value={createDefaultPlatform()}>
        <SidebarContext.Provider value={context}>
          <ul>
            <SessionMenuItem session={session} workspaceId={workspaceId} workspaceName="Fixture"
              feedRow={layout === "feed" ? { subtitle: "Latest conversation activity" } : undefined} />
          </ul>
        </SidebarContext.Provider>
      </PlatformProvider>,
    ));
    const row = container.querySelector<HTMLButtonElement>(`button[data-session-row-layout="${layout}"]`);
    if (!row?.parentElement) throw new Error("Missing session row wrapper");
    const slot = row.querySelector('[data-session-action-slot="number-shortcut"]');
    expect(slot?.className).toBe(`grid h-[18px] shrink-0 items-center justify-items-end ${shortcutWidth}`);
    expect(slot?.querySelector("[data-session-shortcut-badge='1']")).not.toBeNull();
    if (layout === "feed") {
      const titleLine = row.querySelector("[data-session-title-slot]")?.parentElement;
      expect(titleLine?.className).toBe("flex h-[18px] min-w-0 items-center leading-[18px]");
      expect(slot?.parentElement?.hasAttribute("data-session-feed-subtitle")).toBe(true);
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test.each([
  { os: "macos", shortcut: "⌘2" },
  { os: "windows", shortcut: "Ctrl+2" },
] as const)("Pinned ($os) lines up busy and quiet chats and shows the shortcut", async ({ os, shortcut }) => {
  const { createRoot } = await import("react-dom/client");
  const { SessionMenuItem } = await import("../src/react-app/domains/session/sidebar/app-sidebar");
  const { SidebarContext } = await import("../src/react-app/domains/session/sidebar/app-sidebar-provider");
  const { SessionReorderList } = await import("../src/react-app/domains/session/sidebar/session-reorder");
  const { createDefaultPlatform, PlatformProvider } = await import("../src/react-app/kernel/platform");
  const quiet = { id: "quiet-chat", title: "Next pinned conversation" };
  const orderIds = [session.id, quiet.id];
  const context = {
    ...createSidebarContext(os),
    sessionStatusById: { [session.id]: "responding" },
    sessionNumberShortcutByTarget: new Map([[sessionNumberShortcutTargetKey(workspaceId, session.id), 2]]),
  } satisfies SidebarContextValue;
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(
      <PlatformProvider value={createDefaultPlatform()}>
        <SidebarContext.Provider value={context}>
          <SessionReorderList sessionIds={orderIds} orderIds={orderIds} onReorder={noop}>
            <SessionMenuItem session={session} workspaceId={workspaceId} workspaceName="Fixture" isPinned draggable />
            <SessionMenuItem session={quiet} workspaceId={workspaceId} workspaceName="Fixture" isPinned draggable />
          </SessionReorderList>
        </SidebarContext.Provider>
      </PlatformProvider>,
    ));
    const busyItem = container.querySelector(`[data-sidebar-session-id="${session.id}"]`);
    const busyRow = busyItem?.querySelector<HTMLButtonElement>('button[data-session-row-layout="list"]');
    const quietRow = container.querySelector<HTMLButtonElement>(`[data-sidebar-session-id="${quiet.id}"] button[data-session-row-layout="list"]`);
    if (!busyRow || !quietRow) throw new Error("Missing pinned rows");
    const rail = `${sidebarRowPaddingInlineStart(0)}px`;
    expect(busyRow.style.paddingInlineStart).toBe(rail);
    expect(quietRow.style.paddingInlineStart).toBe(rail);
    expect(busyItem?.getAttribute("draggable")).toBe("true");
    const busySlot = busyRow.querySelector("[data-session-loading-indicator]")?.parentElement;
    expect(busyRow.firstElementChild).toBe(busySlot ?? null);
    expect(busyRow.querySelector("[data-session-shortcut-badge='2']")?.textContent).toBe(shortcut);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("only the open chat is highlighted", async () => {
  const { createRoot } = await import("react-dom/client");
  const { SessionMenuItem } = await import("../src/react-app/domains/session/sidebar/app-sidebar");
  const { SidebarContext } = await import("../src/react-app/domains/session/sidebar/app-sidebar-provider");
  const { createDefaultPlatform, PlatformProvider } = await import("../src/react-app/kernel/platform");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const platform = createDefaultPlatform();
  try {
    for (const [selectedSessionId, active] of [[session.id, true], ["another-chat", false]] as const) {
      await act(async () => root.render(
        <PlatformProvider value={platform}>
          <SidebarContext.Provider value={{ ...createSidebarContext("macos"), selectedSessionId }}>
            <ul><SessionMenuItem session={session} workspaceId={workspaceId} workspaceName="Fixture" /></ul>
          </SidebarContext.Provider>
        </PlatformProvider>,
      ));
      expect(container.querySelector("[data-session-row-layout]")?.hasAttribute("data-active")).toBe(active);
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test("sidebar intent waits for dwell, skips scrolling and selection, and hands a single pressed read to the click", async () => {
  const { createRoot } = await import("react-dom/client");
  const { SessionMenuItem } = await import("../src/react-app/domains/session/sidebar/app-sidebar");
  const { SidebarContext } = await import("../src/react-app/domains/session/sidebar/app-sidebar-provider");
  const { createSessionPrefetchIntent } = await import("../src/react-app/domains/session/surface/session-history");
  const { createDefaultPlatform, PlatformProvider } = await import("../src/react-app/kernel/platform");
  const cancel = mock(noop);
  const request = mock(() => cancel);
  const open = mock(noop);
  const scope = createSessionPrefetchIntent();
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const context = { ...createSidebarContext("macos", open), prefetchIntent: scope, onPrefetchSession: request };
  jest.useFakeTimers();
  try {
    await act(async () => root.render(
      <PlatformProvider value={createDefaultPlatform()}>
        <SidebarContext.Provider value={context}>
          <ul onScrollCapture={scope.scroll}>
            <SessionMenuItem session={session} workspaceId={workspaceId} workspaceName="Fixture" />
          </ul>
        </SidebarContext.Provider>
      </PlatformProvider>
    ));
    const row = container.querySelector<HTMLButtonElement>("button[data-session-tab-id]");
    if (!row) throw new Error("Missing sidebar row");
    const fire = (type: string, init: PointerEventInit = {}) => {
      row.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "mouse", isPrimary: true, button: 0, ...init }));
    };
    const pointer = (type: string, init?: PointerEventInit) => act(async () => { fire(type, init); });
    const advance = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
    await pointer("pointerover");
    await advance(64);
    expect(request).not.toHaveBeenCalled();
    await advance(1);
    expect(request).toHaveBeenCalledTimes(1);
    await pointer("pointerdown");
    expect(request).toHaveBeenCalledTimes(1);
    await pointer("pointercancel");
    expect(cancel).toHaveBeenCalledTimes(1);
    await pointer("pointerout");
    for (const init of [{ shiftKey: true }, { metaKey: true }, { ctrlKey: true }, { altKey: true }, { button: 2 }, { isPrimary: false }, { pointerType: "touch" }]) {
      await pointer("pointerdown", init);
    }
    await pointer("pointerover", { buttons: 1 });
    await advance(100);
    await pointer("pointerout");
    expect(request).toHaveBeenCalledTimes(1);

    const scroll = () => act(async () => { container.querySelector("ul")?.dispatchEvent(new Event("scroll")); });
    for (let i = 0; i < 4; i++) {
      await pointer("pointerover");
      await scroll();
      await advance(50);
      await pointer("pointerout");
    }
    await advance(200);
    expect(request).toHaveBeenCalledTimes(1);

    await scroll();
    await act(async () => { fire("pointerover"); fire("pointerdown"); });
    expect(request).toHaveBeenCalledTimes(2);
    expect(cancel).toHaveBeenCalledTimes(1);
    await act(async () => row.click());
    await pointer("pointerout");
    await advance(250);
    expect(request).toHaveBeenCalledTimes(2);
    expect(open).toHaveBeenCalledWith(workspaceId, session.id);
    expect(cancel).toHaveBeenCalledTimes(1);

    const matches = row.matches.bind(row);
    row.matches = (selector) => selector === ":focus-visible" || matches(selector);
    await act(async () => row.focus());
    await advance(64);
    expect(request).toHaveBeenCalledTimes(2);
    await advance(1);
    expect(request).toHaveBeenCalledTimes(3);
    await act(async () => row.blur());
    expect(cancel).toHaveBeenCalledTimes(2);

    await scroll();
    await pointer("pointerover");
    for (let i = 0; i < 4; i++) {
      await advance(80);
      await scroll();
    }
    await advance(99);
    expect(request).toHaveBeenCalledTimes(3);
    await advance(1);
    expect(request).toHaveBeenCalledTimes(4);
    await scroll();
    expect(cancel).toHaveBeenCalledTimes(3);
    await advance(450);
    expect(request).toHaveBeenCalledTimes(4);
    await pointer("pointerout");

    await scroll();
    await act(async () => row.focus());
    await advance(100);
    expect(request).toHaveBeenCalledTimes(5);
    await act(async () => row.blur());
    expect(cancel).toHaveBeenCalledTimes(4);
  } finally {
    await act(async () => root.unmount());
    jest.useRealTimers();
    container.remove();
  }
});
