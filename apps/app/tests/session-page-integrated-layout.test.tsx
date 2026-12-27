/** @jsxImportSource react */
import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { MemoryRouter } from "react-router";

import type { SessionPageProps } from "../src/react-app/domains/session/chat/session-page";

const ownsDom = !GlobalRegistrator.isRegistered && typeof document === "undefined";
const actEnvironment = Reflect.get(globalThis, "IS_REACT_ACT_ENVIRONMENT");

beforeAll(() => {
  if (ownsDom) GlobalRegistrator.register({ url: "http://localhost/", width: 1440, height: 900 });
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

afterAll(async () => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", actEnvironment);
  if (ownsDom) await GlobalRegistrator.unregister();
});

const workspace = { id: "fixture", name: "Fixture", displayName: "Fixture", path: "", preset: "starter", workspaceType: "local" } satisfies SessionPageProps["workspaces"][number];
const session = { id: "ses_layout", title: "Launch plan" };
const page = "<!doctype html><html><body><h1>Launch plan</h1></body></html>";
const noop = () => {};

function pageProps(client: SessionPageProps["jidaiServerClient"]): SessionPageProps {
  return {
    selectedSessionId: session.id,
    selectedWorkspaceId: workspace.id,
    selectedWorkspaceDisplay: workspace,
    selectedWorkspaceRoot: "",
    runtimeWorkspaceId: workspace.id,
    engineUrl: "http://localhost:7/engine2",
    jidaiServerToken: "fixture",
    jidaiServerClient: client,
    workspaces: [workspace],
    clientConnected: true,
    jidaiServerStatus: "connected",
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
      selectedSessionId: session.id,
      workspaceSessionGroups: [{ workspace, sessions: [session], status: "ready" }],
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

test.each([
  { name: "an ordinary Web session", desktop: false, mobile: false, rail: true, breadcrumb: false },
  { name: "a Web session at a phone width", desktop: false, mobile: true, rail: true, breadcrumb: false },
  { name: "a Desktop session", desktop: true, mobile: false, rail: false, breadcrumb: true },
])("the side panel chrome for $name", async ({ desktop, mobile, rail, breadcrumb }) => {
  const { createRoot } = await import("react-dom/client");
  const { createJidaiServerClient } = await import("../src/app/lib/jidai-server");
  const { openTargetFromLocalPath } = await import("../src/react-app/domains/session/artifacts/resolve-open-target");
  const { SessionPage } = await import("../src/react-app/domains/session/chat/session-page");
  const { usePanelTabStore } = await import("../src/react-app/domains/session/panel/panel-tab-store");
  const sessionSurface = await import("../src/react-app/domains/session/surface/session-surface");
  const { createDefaultPlatform, PlatformProvider } = await import("../src/react-app/kernel/platform");
  const { BootStateProvider } = await import("../src/react-app/shell/boot-state");
  const { ShellConfigProvider } = await import("../src/react-app/shell/shell-config");
  const { useUiStateStore } = await import("../src/react-app/shell/ui-state-store");

  const target = openTargetFromLocalPath("/shared/index.html");
  if (!target) throw new Error("The fixture file did not resolve to a target.");
  const originalTabs = usePanelTabStore.getState();
  const originalUi = useUiStateStore.getState();
  const originalElectron = Object.getOwnPropertyDescriptor(window, "__JIDAI_ELECTRON__");
  if (desktop) Object.defineProperty(window, "__JIDAI_ELECTRON__", { value: {}, configurable: true });
  const media = window.matchMedia("(max-width: 1023px)");
  Object.defineProperty(media, "matches", { value: mobile });
  const mediaSpy = spyOn(window, "matchMedia").mockReturnValue(media);
  const fixtureFetch = spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({}));
  const surfaceSpy = spyOn(sessionSurface, "SessionSurface").mockImplementation((props) => <div data-fixture-conversation={props.sessionId} />);
  const cache = new QueryClient({ defaultOptions: { queries: { enabled: false, retry: false } } });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const count = (selector: string) => container.querySelectorAll(selector).length;
  const has = (selector: string) => container.querySelector(selector) !== null;
  try {
    usePanelTabStore.getState().openTab(session.id, { id: target.id, type: "artifact", label: target.name, preview: target.preview, target });
    useUiStateStore.getState().setSidePanelState(session.id, "panel");
    await act(async () => root.render(
      <QueryClientProvider client={cache}><BootStateProvider><ShellConfigProvider>
        <PlatformProvider value={createDefaultPlatform()}>
          <MemoryRouter>
              <SessionPage {...pageProps(createJidaiServerClient({ baseUrl: "http://localhost:7", token: "fixture" }))} />
            </MemoryRouter>
        </PlatformProvider>
      </ShellConfigProvider></BootStateProvider></QueryClientProvider>,
    ));

    const title = [...container.querySelectorAll("h3")].find((heading) => heading.textContent === "index.html");
    expect(title).toBeDefined();
    expect(has('button[aria-label="Close artifact"]')).toBe(true);
    expect({
      tabsInTitlebar: count('[data-panel-titlebar] button[aria-label="Select tab: index.html"]'),
      tabs: count('button[aria-label="Select tab: index.html"]'),
      joinedCard: has("[data-panel-card]"),
      closeInTitlebar: has('[data-panel-titlebar] button[aria-label="Close side panel"]'),
      toolbarTitle: title?.className === "sr-only" ? null : title?.textContent,
      rail: has('aside button[aria-label^="Files ("]'),
      breadcrumb: has('[data-session-header] nav[aria-label="Breadcrumb"]'),
      nativeOnly: ['button[aria-label="Browser"]', '[data-testid^="browser-mode-"]', '[data-testid^="session-computer-"]'].filter(has),
    }).toEqual({ tabsInTitlebar: 0, tabs: 1, joinedCard: false, closeInTitlebar: false, toolbarTitle: "index.html", rail, breadcrumb, nativeOnly: [] });
  } finally {
    await act(async () => root.unmount());
    cache.clear();
    container.remove();
    surfaceSpy.mockRestore();
    fixtureFetch.mockRestore();
    mediaSpy.mockRestore();
    usePanelTabStore.setState(originalTabs, true);
    useUiStateStore.setState(originalUi, true);
    if (originalElectron) Object.defineProperty(window, "__JIDAI_ELECTRON__", originalElectron);
    else Reflect.deleteProperty(window, "__JIDAI_ELECTRON__");
  }
});

test("the file toolbar keeps every control for a Desktop workspace file", async () => {
  const { createRoot } = await import("react-dom/client");
  const { createJidaiServerClient } = await import("../src/app/lib/jidai-server");
  const { openTargetFromLocalPath } = await import("../src/react-app/domains/session/artifacts/resolve-open-target");
  const { usePanelTabStore } = await import("../src/react-app/domains/session/panel/panel-tab-store");
  const { SidePanel } = await import("../src/react-app/domains/session/panel/side-panel");
  const { createDefaultPlatform, PlatformProvider } = await import("../src/react-app/kernel/platform");

  const target = openTargetFromLocalPath("/shared/index.html");
  if (!target) throw new Error("The fixture file did not resolve to a target.");
  const originalTabs = usePanelTabStore.getState();
  const client = createJidaiServerClient({ baseUrl: "http://localhost:7", token: "fixture" });
  const read = spyOn(client, "readWorkspaceFile").mockImplementation(async (_workspaceId, path) => ({ path, content: page, bytes: page.length, updatedAt: 1 }));
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  let closed = 0;
  try {
    usePanelTabStore.getState().openTab(session.id, { id: target.id, type: "artifact", label: target.name, preview: target.preview, target });
    await act(async () => root.render(
      <QueryClientProvider client={cache}><PlatformProvider value={createDefaultPlatform()}>
        <SidePanel sessionId={session.id} client={client} workspaceId={workspace.id} workspaceRoot=""
          compactChrome titlebar emptyView="chooser" onShowEmptyChooser={noop} onOpenFiles={noop} onClose={() => { closed += 1; }} />
      </PlatformProvider></QueryClientProvider>,
    ));
    const controls = () => [...container.querySelector("h3")?.parentElement?.parentElement?.querySelectorAll("button") ?? []]
      .map((button) => button.getAttribute("aria-label") ?? button.textContent);
    for (let attempt = 0; attempt < 100 && !controls().includes("Edit"); attempt += 1) {
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    }

    const heading = container.querySelector("h3");
    expect(heading?.textContent).toBe("index.html");
    expect(heading?.className).not.toBe("sr-only");
    expect(controls()).toEqual(["Show folder files", "Edit", "Artifact actions", "Close artifact"]);
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Close artifact"]')?.click());
    expect(closed).toBe(1);
  } finally {
    await act(async () => root.unmount());
    cache.clear();
    container.remove();
    read.mockRestore();
    usePanelTabStore.setState(originalTabs, true);
  }
});
