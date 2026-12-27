import { afterAll, afterEach, expect, mock, spyOn, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { toast } from "sonner";
import { canPreviewInPanel } from "../src/components/ui/file-actions/can-preview-in-panel";
import type { FileActionPreview } from "../src/components/ui/file-actions/types";
import { sameOpenTargets, type OpenTarget } from "../src/react-app/domains/session/artifacts/open-target";
import { openTargetFromLocalPath, planFileOpen, verifySessionOpenTargets } from "../src/react-app/domains/session/artifacts/resolve-open-target";

function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("Missing fixture");
  return value;
}

test("the preview predicate matches the actual panel, including Office and spreadsheet extensions", () => {
  const cases: ReadonlyArray<[FileActionPreview, string, boolean]> = [
    ["markdown", "a.mmd", true], ["code", "a.ts", true], ["html", "a.html", true],
    ["image", "a.webp", true], ["pdf", "a.pdf", true], ["text", "a.log", true],
    ["sheet", "a.csv", true], ["sheet", "a.tsv", true], ["sheet", "a.XLSX", true], ["sheet", "a.xls", false],
    ["document", "a.DOCX", true], ["document", "a.doc", false], ["slides", "a.PPTX", true],
    ["slides", "a.ppt", false], ["slides", "a.odp", false], ["slides", "a.key", false], ["slides", "a.pot", false],
    ["external", "a.bin", false], ["browser", "https://example.com", false],
  ];
  for (const [preview, path, supported] of cases) {
    expect(canPreviewInPanel({ preview, path })).toBe(supported);
  }
  expect(canPreviewInPanel({ preview: "slides", path: "deck.POTX" })).toBe(false);
});

function openTarget(value: string, metadata: Partial<OpenTarget> = {}): OpenTarget {
  return { ...required(openTargetFromLocalPath(value)), ...metadata };
}

test("a verification error changes target equality and does not claim a file is missing", async () => {
  const file = openTarget("report.md");
  const failed = { ...file, verification: "verification-error" } as const;
  expect(sameOpenTargets([file], [failed])).toBe(false);
  expect(sameOpenTargets([failed], [{ ...failed }])).toBe(true);
  const context = { origin: "remote", canOpenLocally: false } as const;
  expect(await planFileOpen(failed, context)).toMatchObject({ kind: "unavailable", reason: "verification-error" });
  expect(await planFileOpen(file, { ...context, findInWorkspace: async () => { throw new Error("offline"); } })).toMatchObject({ kind: "unavailable", reason: "verification-error" });
  expect(await planFileOpen(file, { ...context, findInWorkspace: async () => null })).toEqual({ kind: "unavailable", message: "This file is on another machine or is no longer available." });
  expect(await planFileOpen(file, { origin: "local", canOpenLocally: true, findInWorkspace: async () => { throw new Error("offline"); }, findOnComputer: async () => null })).toMatchObject({ kind: "unavailable", reason: "verification-error" });
});

test("bulk session verification keeps links and does not mark files missing on connection failure", async () => {
  const file = openTarget("report.md", { exists: true, verification: "verified-present" });
  const url: OpenTarget = { id: "url", kind: "url", name: "Example", value: "https://example.com/", preview: "browser", confidence: 100, reason: "link" };
  const resolveArtifacts = mock(async () => { throw new Error("offline"); });
  const input = [file, url];
  expect(await verifySessionOpenTargets({ resolveArtifacts }, "worker", input, "chat")).toEqual([
    { ...file, exists: undefined, verification: "verification-error" }, { ...url, exists: true },
  ]);
  expect(resolveArtifacts).toHaveBeenCalledWith("worker", input, { sessionId: "chat" });
  const present = mock(async () => ({ items: [openTarget("report.md", { exists: false })] }));
  expect(await verifySessionOpenTargets({ resolveArtifacts: present }, "worker", [file], "chat"))
    .toEqual([{ ...file, exists: false, verification: "verified-missing" }]);
});

test("explicit preview rejects both native-only resolution and unsupported workspace files", async () => {
  const target = openTarget("/work/report.txt");
  const plan = await planFileOpen(target, {
    origin: "local", canOpenLocally: true, workspaceRoot: "/work", intent: "preview",
    findInWorkspace: async () => null, findOnComputer: async (path) => path,
  });
  expect(plan).toMatchObject({ kind: "unavailable", reason: "preview-unavailable" });
  expect(await planFileOpen(openTarget("report.ppt", { exists: true }), {
    origin: "remote", canOpenLocally: false, intent: "preview",
  })).toMatchObject({ kind: "unavailable", reason: "preview-unavailable" });
});

const ownedDom = typeof window === "undefined";
if (ownedDom) GlobalRegistrator.register({ url: "http://localhost/" });
const previousAct = Reflect.get(globalThis, "IS_REACT_ACT_ENVIRONMENT");
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const { LinkActionMenu } = await import("../src/components/markdown/link-action-menu");
const { PlatformProvider, createDefaultPlatform } = await import("../src/react-app/kernel/platform");
const { openSessionFile } = await import("../src/react-app/domains/session/artifacts/open-session-file");

let root: Root | undefined;
let host: HTMLElement | undefined;
const desktopBackup = window.__JIDAI_ELECTRON__;
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = undefined;
  host?.remove();
  host = undefined;
  window.__JIDAI_ELECTRON__ = desktopBackup;
});
afterAll(async () => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", previousAct);
  if (ownedDom) await GlobalRegistrator.unregister();
});

function client(baseUrl: string, file = openTarget("report.md", { exists: true, fileScope: "workspace" })) {
  return {
    baseUrl,
    resolveArtifacts: mock(async () => ({ items: [file] })),
    downloadWorkspaceFile: mock(async () => ({ data: new Uint8Array([0, 255, 128, 42]).buffer, contentType: "application/octet-stream", filename: file.name })),
  };
}

test("a session preview reports native-only files without invoking desktop open or reveal", async () => {
  const nativePath = "/home/user/outside/report.md";
  const invokeDesktop = mock(async (command: string) => {
    if (command === "__homeDir") return "/home/user";
    if (command === "__resolveChatFilePath") return nativePath;
    throw new Error(`Unexpected IPC: ${command}`);
  });
  Object.defineProperty(window, "__JIDAI_ELECTRON__", { configurable: true, writable: true, value: { invokeDesktop } });
  const info = spyOn(toast, "info").mockReturnValue("preview-fixture");
  const onPreview = mock(() => {});
  const boundClient = client("http://localhost:8765");
  boundClient.resolveArtifacts.mockResolvedValueOnce({ items: [] });
  try {
    await openSessionFile({ desktop: true, client: boundClient, runtimeWorkspaceId: "work", workspaceRoot: "/workspace" }, openTarget(nativePath), { intent: "preview" }, "chat", onPreview);
    expect(invokeDesktop.mock.calls.map(([command]) => command)).toContain("__resolveChatFilePath");
    expect(invokeDesktop.mock.calls.every(([command]) => command === "__resolveChatFilePath" || command === "__homeDir")).toBe(true);
    expect(info).toHaveBeenCalledWith("This file can't be opened in the panel.", expect.objectContaining({ action: expect.any(Object) }));
    expect(onPreview).not.toHaveBeenCalled();
  } finally {
    info.mockRestore();
  }
});

test("a named-app failure invokes only the named-app IPC and copies the discovered path on recovery", async () => {
  const nativePath = "/workspace/nested/report.md";
  const invokeDesktop = mock(async (command: string, ..._args: unknown[]) => {
    if (command === "__openWithApp") return "The selected app declined the file.";
    throw new Error(`Unexpected IPC: ${command}`);
  });
  Object.defineProperty(window, "__JIDAI_ELECTRON__", { configurable: true, writable: true, value: { invokeDesktop } });
  const error = spyOn(toast, "error").mockReturnValue("named-app-fixture");
  const copy = spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  const boundClient = client("http://localhost:8765");
  const onPreview = mock(() => {});
  try {
    await openSessionFile({ desktop: true, client: boundClient, runtimeWorkspaceId: "work", workspaceRoot: "/workspace" }, openTarget("report.md"), { appName: app.name, appPath: app.appPath, nativePath }, "chat", onPreview);
    expect(invokeDesktop.mock.calls).toEqual([["__openWithApp", nativePath, app.appPath, "/workspace"]]);
    expect(boundClient.resolveArtifacts).not.toHaveBeenCalled();
    expect(onPreview).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith("Couldn't open report.md with Example Editor", { description: "The selected app declined the file.", action: { label: "Copy path", onClick: expect.any(Function) } });
    const action = required(error.mock.calls[0]?.[1]?.action);
    if (typeof action !== "object" || !("onClick" in action)) throw new Error("Missing copy recovery");
    Reflect.apply(action.onClick, undefined, []);
    expect(copy).toHaveBeenCalledWith(nativePath);
  } finally {
    error.mockRestore();
    copy.mockRestore();
  }
});

const app = { name: "Example Editor", appPath: "/Applications/Example.app", icon: null };

async function render(element: ReactNode) {
  if (!root) {
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
  }
  await act(async () => root?.render(element));
}

test("the Markdown link menu offers panel preview only for supported file formats", async () => {
  const anchor = document.body.appendChild(document.createElement("button"));
  const onOpenTarget = mock(() => {});
  const platform = createDefaultPlatform();
  try {
    for (const [extension, supported] of [["ppt", false], ["key", false], ["odp", false], ["xls", false], ["doc", false], ["pptx", true], ["docx", true], ["xlsx", true]] as const) {
      const target = openTarget(`report.${extension}`);
      await render(createElement(PlatformProvider, { value: platform, children: createElement(LinkActionMenu, { target, anchor, onOpenTarget, onClose: () => {} }) }));
      const buttons = [...document.querySelectorAll("button")];
      expect(buttons.some((button) => button.textContent?.trim() === "Copy path")).toBe(true);
      expect(buttons.some((button) => button.textContent?.trim() === "Open in panel")).toBe(supported);
    }
  } finally {
    anchor.remove();
  }
});
