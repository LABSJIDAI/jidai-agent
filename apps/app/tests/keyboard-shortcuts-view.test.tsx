/** @jsxImportSource react */
import { afterAll, afterEach, beforeEach, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

const ownsDom = !GlobalRegistrator.isRegistered;
if (ownsDom) GlobalRegistrator.register({ url: "http://localhost/" });
const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
const { PlatformProvider, createDefaultPlatform } = await import("../src/react-app/kernel/platform");
const { actionKeys, useActionShortcutsStore } = await import("../src/react-app/kernel/app-actions");
const { KeyboardShortcutsView } = await import("../src/react-app/domains/settings/pages/keyboard-shortcuts-view");
type Root = import("react-dom/client").Root;

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
afterAll(async () => { if (ownsDom) await GlobalRegistrator.unregister(); });

let root: Root | null = null;
let container: HTMLDivElement | null = null;
let queryClient: InstanceType<typeof QueryClient> | null = null;

beforeEach(() => { useActionShortcutsStore.getState().resetAction("dictation.toggle"); });

afterEach(async () => {
  if (root) {
    await act(async () => { root?.unmount(); });
    root = null;
  }
  queryClient?.clear();
  queryClient = null;
  container?.remove();
  container = null;
  document.body.innerHTML = "";
  useActionShortcutsStore.getState().resetAction("dictation.toggle");
});

async function mount(os: "macos" | "windows" | "linux") {
  container = document.createElement("div");
  document.body.append(container);
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <PlatformProvider value={{ ...createDefaultPlatform(), os }}>
        <QueryClientProvider client={queryClient!}>
          <KeyboardShortcutsView
            client={null}
            pickerOptions={[]}
            baseUrl="http://localhost"
            directory=""
            onOpenProviders={() => {}}
          />
        </QueryClientProvider>
      </PlatformProvider>,
    );
  });
}

function row(): HTMLElement {
  const found = container?.querySelector<HTMLElement>('[data-testid="action-shortcut-row"][data-action="dictation.toggle"]');
  if (!found) throw new Error("Missing dictation row");
  return found;
}

async function startRecording() {
  await act(async () => { row().querySelector<HTMLButtonElement>("[data-shortcut-recorder]")?.click(); });
  const button = row().querySelector<HTMLButtonElement>('[data-shortcut-recorder="recording"]');
  if (!button) throw new Error("Missing active recorder");
  return button;
}

async function press(target: EventTarget, init: KeyboardEventInit) {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  // Happy DOM's getModifierState("AltGraph") erroneously aliases altKey; real browsers return false for Option/Alt.
  event.getModifierState = (key: string) => key === "Meta" ? event.metaKey : key === "Alt" ? event.altKey : key === "Control" ? event.ctrlKey : key === "Shift" ? event.shiftKey : false;
  await act(async () => { target.dispatchEvent(event); });
}

const keys = () => actionKeys(useActionShortcutsStore.getState(), "dictation.toggle");

test("the recorder waits for a whole chord and saves it", async () => {
  await mount("macos");
  const recorder = await startRecording();
  const before = keys();
  await press(recorder, { key: "Alt", code: "AltRight", altKey: true });
  expect(keys()).toBe(before);
  await press(recorder, { key: "d", code: "KeyD", metaKey: true, altKey: true });
  expect(keys()).toBe("Mod+Alt+D");
  expect(row().querySelector('[data-shortcut-recorder="recording"]')).toBeNull();
});

test("Escape leaves the shortcut as it was", async () => {
  await mount("windows");
  const before = keys();
  await press(await startRecording(), { key: "Escape", code: "Escape" });
  expect(row().querySelector('[data-shortcut-recorder="recording"]')).toBeNull();
  expect(keys()).toBe(before);
});
