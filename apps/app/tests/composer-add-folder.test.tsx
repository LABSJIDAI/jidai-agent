import { afterAll, expect, mock, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import type { ComposerAttachment } from "../src/app/types";

const ownsDom = !GlobalRegistrator.isRegistered;
if (ownsDom) GlobalRegistrator.register({ url: "http://localhost/" });
mock.module("../src/components/model-select", () => ({ ModelSelect: () => null }));
await import("@lexical/react/LexicalComposer.js");
const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
const { ReactSessionComposer } = await import("../src/react-app/domains/session/surface/composer/composer");
type ComposerProps = Parameters<typeof ReactSessionComposer>[0];
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
afterAll(async () => { if (ownsDom) await GlobalRegistrator.unregister(); });

const noop = () => {};
const asyncEmpty = async () => [];
function composerProps(overrides: Partial<ComposerProps>): ComposerProps {
  return {
    draft: "", mentions: {}, onDraftChange: noop, onSend: noop, onSteer: noop, onQueue: noop, onStop: noop,
    busy: false, steering: false, queuedCount: 0, disabled: false, statusLabel: "", modelPickerOpen: false,
    selectedModel: { providerID: "openai", modelID: "gpt" }, sessionId: "ses_folder",
    onModelPickerOpenChange: noop, onModelChange: noop, attachments: [], onAttachFiles: noop,
    onRemoveAttachment: noop, attachmentsEnabled: true, attachmentsDisabledReason: null,
    modelVariantLabel: "", modelVariant: null, onModelVariantChange: noop, agentLabel: "", selectedAgent: null,
    listAgents: asyncEmpty, onSelectAgent: noop, listCommands: asyncEmpty, recentFiles: [], searchFiles: asyncEmpty,
    onInsertMention: noop, onPasteText: noop, onUnsupportedFileLinks: noop, pastedText: [],
    onExpandPastedText: noop, onRemovePastedText: noop,
    ...overrides,
  };
}

const settle = async () => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); }); };

async function withComposer(overrides: Partial<ComposerProps>, run: (container: HTMLElement) => Promise<void>) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    await act(async () => {
      root.render(<QueryClientProvider client={client}><ReactSessionComposer {...composerProps(overrides)} /></QueryClientProvider>);
    });
    await settle();
    await run(container);
  } finally {
    await act(async () => { root.unmount(); });
    client.clear();
    container.remove();
  }
}

async function menuItems(container: HTMLElement) {
  const trigger = container.querySelector<HTMLButtonElement>("[data-composer-plus-trigger]");
  if (!trigger) throw new Error("Missing the + menu");
  await act(async () => { trigger.click(); });
  await settle();
  return [...document.querySelectorAll<HTMLElement>("[data-plus-menu-item]")];
}

function dropEvent(transfer: { files: File[]; items?: unknown[] }) {
  const event = new Event("drop", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "dataTransfer", { value: transfer });
  return event;
}

function attachment(name: string, path?: string): ComposerAttachment {
  const file = new File(["x"], name, { type: "text/css" });
  return { id: `att-${path ?? name}`, name, mimeType: "text/css", size: 1, kind: "file", file, ...(path ? { path } : {}) };
}

test("without folder support the composer has no folder picker, menu item or folder handling", async () => {
  const attachedFiles: File[][] = [];
  await withComposer({ onAttachFiles: (files) => { attachedFiles.push(files); } }, async (container) => {
    expect(container.querySelector("[data-composer-folder-input]")).toBeNull();
    expect(container.querySelectorAll('input[type="file"]')).toHaveLength(1);
    expect(container.innerHTML).not.toContain("webkitdirectory");

    const folderFile = new File([""], "site");
    const editor = container.querySelector<HTMLElement>('[contenteditable="true"]');
    let asked = 0;
    const item = { kind: "file", webkitGetAsEntry: () => { asked += 1; return null; }, getAsFile: () => folderFile };
    await act(async () => { editor?.dispatchEvent(dropEvent({ files: [folderFile], items: [item] })); });
    expect(asked).toBe(0);
    expect(attachedFiles).toEqual([[folderFile]]);

    const items = await menuItems(container);
    expect(items.map(element => element.dataset.plusMenuItem)).not.toContain("attach-folder");
    expect(document.body.textContent).toContain("Attach a file");
    expect(document.body.textContent).not.toContain("Add a folder");
  });
});

test("each folder file has its own chip with its path, and removing one leaves the rest", async () => {
  const long = "site/assets/images/marketing/2026/launch/hero-banner.css";
  const attachments = [attachment("style.css", "site/css/style.css"), attachment("hero-banner.css", long), attachment("notes.css")];
  const removed: string[] = [];
  const draft = attachments.map(({ id }) => `[attachment ${id}]`).join("");
  await withComposer({ attachments, draft, onRemoveAttachment: (id) => { removed.push(id); } }, async (container) => {
    const chips = [...container.querySelectorAll<HTMLElement>("[data-attachment-id]")];
    expect(chips.map(chip => chip.title)).toEqual(["site/css/style.css", long, "notes.css"]);
    expect(chips[0]?.textContent).toContain("site/css/style.css");
    expect(chips[1]?.textContent).toContain("site/…/launch/hero-banner.css");
    expect(chips[1]?.textContent).not.toContain("marketing");
    expect(chips[2]?.textContent).toContain("notes.css");

    const remove = chips[1]?.querySelector<HTMLButtonElement>("button[data-attachment-remove-id]");
    expect(remove?.dataset.attachmentRemoveId).toBe(`att-${long}`);
    await act(async () => { remove?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })); remove?.click(); });
    expect(removed).toEqual([`att-${long}`]);
  });
});
