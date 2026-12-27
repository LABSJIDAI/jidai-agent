/** @jsxImportSource react */
import { fencedPage } from "../src/react-app/domains/session/artifacts/fenced-page";
import { afterAll, afterEach, beforeEach, expect, mock, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Root } from "react-dom/client";

const ownedDom = !GlobalRegistrator.isRegistered;
if (ownedDom) GlobalRegistrator.register({ url: "http://localhost/", settings: {
  disableCSSFileLoading: true, disableJavaScriptFileLoading: true, disableJavaScriptEvaluation: true, handleDisabledFileLoadingAsSuccess: true,
} });
const previousAct = Reflect.get(globalThis, "IS_REACT_ACT_ENVIRONMENT");
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");
const { TooltipProvider } = await import("../src/components/ui/tooltip");
const { createJidaiServerClient, JidaiServerError } = await import("../src/app/lib/jidai-server");
const { openTargetFromWorkspaceFile } = await import("../src/react-app/domains/session/artifacts/open-target");
const { PlatformProvider, createDefaultPlatform } = await import("../src/react-app/kernel/platform");
const { ArtifactPanel } = await import("../src/react-app/domains/session/artifacts/artifact-panel");

const page = `<!DOCTYPE html><html><head><title>Lumen</title>
<link rel="stylesheet" href="style.css?v=2"><link rel="stylesheet" media="print" href="../shared/print.css"><link rel="stylesheet" href="https://example.com/font.css">
<link rel="stylesheet" href="/root.css"><link rel="icon" href="icon.png">
</head><body><h1>Lumen</h1><script src="./js/script.js"></script><script src="//cdn.example.com/lib.js"></script><script>window.inline = 1</script></body></html>`;
const files: Record<string, string> = {
  "site/index.html": page,
  "site/style.css": "h1 { color: rebeccapurple }",
  "shared/print.css": "h1 { color: black }",
  "site/js/script.js": 'document.title = "</script><b>ran"',
};

let container: HTMLDivElement;
let root: Root;
let queries: QueryClient;
beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(async () => {
  await act(async () => root.unmount());
  queries.clear();
  container.remove();
});
afterAll(async () => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", previousAct);
  if (ownedDom) await GlobalRegistrator.unregister();
});

const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
async function eventually(check: () => void) {
  for (let attempt = 0; ; attempt += 1) {
    try { check(); return; }
    catch (error) { if (attempt === 100) throw error; }
    await settle();
  }
}

async function openPage(runPages: boolean | undefined) {
  const server = createJidaiServerClient({ baseUrl: "https://worker.example.test" });
  const readWorkspaceFile = mock<typeof server.readWorkspaceFile>(async (_workspace, path) => {
    const content = files[path];
    if (content === undefined) throw new JidaiServerError(404, "not_found", "File not found");
    return { path, content, bytes: content.length, updatedAt: 10 };
  });
  const target = openTargetFromWorkspaceFile("site/index.html");
  if (!target) throw new Error("no target");
  await act(async () => {
    root.render(<QueryClientProvider client={queries}><PlatformProvider value={createDefaultPlatform()}><TooltipProvider>
      <ArtifactPanel client={{ ...server, readWorkspaceFile }} workspaceId="work" workspaceRoot="/fixture/workspace" sessionId="chat" onClose={() => {}}
        runPages={runPages} tab={{ id: target.id, type: "artifact", label: target.name, preview: target.preview, target }} />
    </TooltipProvider></PlatformProvider></QueryClientProvider>);
  });
  await eventually(() => expect(container.querySelector("iframe")).not.toBeNull());
  await settle();
  return { frame: container.querySelector("iframe"), reads: readWorkspaceFile.mock.calls };
}

test("with Cloud chats off the file panel shows the page exactly as before: the file as written and one read", async () => {
  for (const runPages of [undefined, false]) {
    const { frame, reads } = await openPage(runPages);
    expect(frame?.getAttribute("srcdoc")).toBe(fencedPage(page));
    expect(frame?.getAttribute("sandbox")).toBe("allow-scripts");
    expect(reads.map(call => call[1])).toEqual(["site/index.html"]);
    await act(async () => root.render(null));
    queries.clear();
  }
});
