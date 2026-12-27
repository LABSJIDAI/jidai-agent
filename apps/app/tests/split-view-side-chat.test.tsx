import { afterAll, beforeAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, useState } from "react";
import { MemoryRouter } from "react-router";

import type { SessionPageProps } from "../src/react-app/domains/session/chat/session-page";

const ownsDom = !GlobalRegistrator.isRegistered && typeof document === "undefined";
const actEnvironment = Reflect.get(globalThis, "IS_REACT_ACT_ENVIRONMENT");

beforeAll(() => {
  if (ownsDom) GlobalRegistrator.register({ url: "http://localhost/", width: 1440, height: 900 });
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
  // The list draws only the rows that fit, and here nothing has a height of its own.
  Object.defineProperties(HTMLElement.prototype, { offsetHeight: { configurable: true, get: () => 600 }, offsetWidth: { configurable: true, get: () => 300 } });
});

afterAll(async () => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", actEnvironment);
  if (ownsDom) await GlobalRegistrator.unregister();
});

const workspace = { id: "workspace", name: "Sam’s workspace", path: "/fixture/workspace", preset: "starter", workspaceType: "local" } satisfies SessionPageProps["workspaces"][number];
const ordinarySession = { id: "ordinary-chat", title: "Weekly notes" };
const noop = () => {};

function sessionPageProps(sessionId: string): SessionPageProps {
  return {
    selectedSessionId: sessionId,
    selectedWorkspaceId: workspace.id,
    selectedWorkspaceDisplay: workspace,
    selectedWorkspaceRoot: workspace.path,
    runtimeWorkspaceId: null,
    workspaces: [workspace],
    clientConnected: true,
    jidaiServerStatus: "connected",
    jidaiServerClient: null,
    developerMode: false,
    headerStatus: "",
    busyHint: null,
    startupPhase: "ready",
    providerConnectedIds: [],
    mcpConnectedCount: 0,
    todos: [],
    sessionLoadingById: () => false,
    runtimeSessionStatusById: {},
    sessionNumberShortcuts: { modifierHeld: false, os: "macos", targets: [] },
    onOpenSettings: noop,
    onOpenExtensions: noop,
    sidebar: {
      selectedWorkspaceId: workspace.id,
      selectedSessionId: sessionId,
      workspaceSessionGroups: [{ workspace, sessions: [ordinarySession], status: "ready" }],
      sessionStatusById: {},
      workspaceConnectionStateById: {},
      newTaskDisabled: false,
      sidebarHydratedFromCache: true,
      startupPhase: "ready",
      onSelectWorkspace: noop,
      onOpenSession: noop,
      onCreateTaskInWorkspace: noop,
      onCreateSplitTaskInWorkspace: noop,
      onOpenRenameWorkspace: noop,
      onRevealWorkspace: noop,
      onRetryWorkspace: noop,
      onForgetWorkspace: noop,
      onOpenCreateWorkspace: noop,
    },
  };
}

test("a side conversation is drawn beside the open one, which the archive keys keep to", async () => {
  const { mock, spyOn } = await import("bun:test");
  const { createRoot } = await import("react-dom/client");
  const { createJidaiServerClient } = await import("../src/app/lib/jidai-server");
  const { createDefaultPlatform, PlatformProvider } = await import("../src/react-app/kernel/platform");
  const { ShellConfigProvider } = await import("../src/react-app/shell/shell-config");
  const { BootStateProvider } = await import("../src/react-app/shell/boot-state");
  const { SessionPage } = await import("../src/react-app/domains/session/chat/session-page");
  const { useWorkbenchStore, workbenchSessionKey } = await import("../src/react-app/domains/session/chat/workbench-store");
  const { useSessionManagementStore } = await import("../src/react-app/domains/session/sidebar/session-management-store");
  const { useShellShortcuts } = await import("../src/react-app/shell/use-shell-shortcuts");
  const { CommandPalette } = await import("../src/react-app/shell/command-palette");
  const main = { workspaceId: workspace.id, sessionId: "primary-fixture", title: "Weekly notes" };
  const side = { workspaceId: workspace.id, sessionId: "side-fixture", title: "Side research" };
  const inventory = [{ workspace, status: "ready" as const, sessions: [
    { id: main.sessionId, title: main.title },
    { id: side.sessionId, title: side.title, jidaiSessionLink: { kind: "side" as const, parentID: main.sessionId, owned: true as const } },
  ] }];
  const createSide = mock(() => {});
  const tabs = [main, side];
  const originalWorkbench = useWorkbenchStore.getState();
  const originalManagement = useSessionManagementStore.getState();
  const cache = new QueryClient({ defaultOptions: { queries: { enabled: false, retry: false } } });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const archive = mock((_sessionId: string, _archived: boolean, _workspaceId: string) => {});
  const remove = mock((_sessionId: string, _workspaceId: string) => {});
  const rename = mock((_sessionId: string, _title: string, _workspaceId: string) => {});
  const client = createJidaiServerClient({ baseUrl: "http://localhost:7", token: "fixture" });
  const initial = sessionPageProps(main.sessionId);
  const surface = { draftScope: "fixture", workspaceRoot: workspace.path } as NonNullable<SessionPageProps["surface"]>;

  function Chat() {
    const [selected, setSelected] = useState(main.sessionId);
    const { commandPaletteOpen, setCommandPaletteOpen } = useShellShortcuts({ onToggleArchiveSession: () => archive(main.sessionId, true, workspace.id) });
    const currentSession = { workspaceId: workspace.id, sessionId: selected };
    return <><SessionPage {...initial} selectedSessionId={selected} runtimeWorkspaceId={workspace.id} engineUrl="http://localhost:7/engine2"
      jidaiServerToken="fixture" jidaiServerClient={client} surface={surface}
      currentSessionArchive={{ archived: false, toggle: () => archive(main.sessionId, true, workspace.id) }}
      onStartSideChatWithQuote={noop}
      onArchiveSession={archive} onDeleteSession={remove} onRenameSession={rename}
      resolvePaneRuntime={pane => ({ status: "unavailable", workspaceId: pane.workspaceId, workspaceTitle: workspace.name, message: "Fixture pane" })}
      sidebar={{ ...initial.sidebar, selectedSessionId: selected, workspaceSessionGroups: inventory, onCreateSplitTaskInWorkspace: createSide, onOpenSession: (_workspace, id) => setSelected(id) }} />
      <CommandPalette open={commandPaletteOpen} onClose={() => setCommandPaletteOpen(false)}
        currentSession={currentSession} onCreateNewSplitSession={createSide}
        developerMode={false} sessions={[]} onOpenSession={noop} onCreateNewSession={noop} onOpenSettings={noop} onOpenExtensions={noop} />
    </>;
  }
  const platform = { ...createDefaultPlatform(), os: "macos" as const };
  const pressArchive = () => act(async () => {
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "E", metaKey: true, shiftKey: true, bubbles: true, cancelable: true }));
  });
  try {
    useWorkbenchStore.setState({ primary: main, tabs, sideChats: { [workbenchSessionKey(main)]: [side] }, secondary: side, focusedPane: "primary" });
    useSessionManagementStore.setState({ groupsByWorkspace: { [workspace.id]: { groups: [{ id: "review", label: "Review group" }], assignments: {} } } });
    const sessionSurface = await import("../src/react-app/domains/session/surface/session-surface");
    const fixtureFetch = spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({}));
    const surfaceSpy = spyOn(sessionSurface, "SessionSurface").mockImplementation(() => <div data-fixture-conversation />);
    const selectionSideChat = await import("../src/react-app/domains/session/links/selection-side-chat");
    const selectionSpy = spyOn(selectionSideChat, "SelectionSideChat").mockImplementation(() => <div data-fixture-selection-side-chat />);
    try {
      await act(async () => root.render(<QueryClientProvider client={cache}><BootStateProvider><ShellConfigProvider>
        <PlatformProvider value={platform}><MemoryRouter><Chat /></MemoryRouter></PlatformProvider>
      </ShellConfigProvider></BootStateProvider></QueryClientProvider>));
      const sideButtons = '[data-workbench-pane-header="secondary"] button';
      const sideMenu = '[aria-label="Side research: Conversation menu"]';
      expect(document.querySelector(sideMenu)).toBeNull();
      expect(document.querySelector('[data-start-side-chat-button]')).toBeNull();
      expect(document.querySelector('[data-workbench-pane-header="secondary"] [aria-label="Archive conversation"]')).toBeNull();
      expect(document.querySelector('[data-workbench-pane-header="secondary"] [aria-label="Open as main conversation"]')).not.toBeNull();
      await act(async () => document.querySelector<HTMLElement>(sideButtons)?.focus());
      await pressArchive();
      expect(archive.mock.calls).toEqual([[main.sessionId, true, workspace.id]]);
    } finally { selectionSpy.mockRestore(); surfaceSpy.mockRestore(); fixtureFetch.mockRestore(); }
  } finally {
    await act(async () => root.unmount());
    useWorkbenchStore.setState(originalWorkbench, true);
    useSessionManagementStore.setState(originalManagement, true);
    cache.clear();
    container.remove();
  }
});
