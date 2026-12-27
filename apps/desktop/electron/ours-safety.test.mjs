import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { installBrowserPartitionPermissionHandlers } from "./media-permissions.mjs";
import { orphanedPackagedSidecarPids } from "./runtime.mjs";
import { openChatWorkspaceFile, runsWhenOpened } from "./workspace-file-access.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("a script for an app is always asked about", async () => {
  const calls = [...(await read("./main.mjs")).matchAll(/computerControl\.script\(([^;]*)\);/g)].map((m) => m[1]);
  assert.deepEqual(calls, ["args, { ...options, approveEachScript: true }"]);
});

test("a page in the app's browser can't hear, see or find the person", () => {
  let request, check;
  installBrowserPartitionPermissionHandlers({ setPermissionRequestHandler: (f) => { request = f; }, setPermissionCheckHandler: (f) => { check = f; } });
  for (const name of ["media", "audioCapture", "geolocation", "notifications", "clipboard-read", "display-capture", "openExternal", "hid", "usb", "serial"]) {
    request(null, name, (yes) => assert.equal(yes, false, name));
    assert.equal(check(null, name), false, name);
  }
  assert.equal(check(null, "fullscreen"), true);
});

test("a click on a name in an answer opens a document and only shows a program", async () => {
  const folder = await realpath(await mkdtemp(join(tmpdir(), "jidai-open-")));
  try {
    const done = [];
    const actions = { openPath: async (path) => { done.push(["open", path]); return ""; }, revealPath: (path) => done.push(["show", path]) };
    for (const name of ["notes.md", "run.command", "Setup.PKG", "tool.sh"]) {
      await writeFile(join(folder, name), "x");
      await openChatWorkspaceFile(folder, join(folder, name), actions);
    }
    assert.deepEqual(done.map(([what, path]) => [what, path.slice(folder.length + 1)]), [["open", "notes.md"], ["show", "run.command"], ["show", "Setup.PKG"], ["show", "tool.sh"]]);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("a program needs no ending to be one", async () => {
  const folder = await mkdtemp(join(tmpdir(), "jidai-runs-"));
  try {
    await writeFile(join(folder, "Read me"), "#!/bin/sh\n", { mode: 0o755 });
    await writeFile(join(folder, "Notes"), "x", { mode: 0o644 });
    await mkdir(join(folder, "Foo.app"));
    assert.equal(await runsWhenOpened(join(folder, "Read me")), process.platform !== "win32");
    assert.equal(await runsWhenOpened(join(folder, "Notes")), false);
    assert.equal(await runsWhenOpened(`${join(folder, "Foo.app")}/`), true);
    assert.equal(await runsWhenOpened(folder), false);
    assert.equal(await runsWhenOpened("/tmp/a.afploc"), true);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("a preview speaks with nobody, and gets nothing of the window's bridge", async () => {
  const [main, preload, frames] = await Promise.all(["./main.mjs", "./preload.mjs", "./frames.cjs"].map(read));
  assert.match(main, /registerPreloadScript\(\{ type: "frame", filePath: path\.join\(__dirname, "frames\.cjs"\) \}\)/);
  assert.match(main, /appendSwitch\("blink-settings", "dnsPrefetchingEnabled=false"\)/);
  assert.match(frames, /"RTCPeerConnection", "webkitRTCPeerConnection"/);
  // Frames get this file too, so everything in it is for the page of the window alone.
  const rest = preload.replace(/^import .*$/gm, "").replace(/^\/\/.*$/gm, "").trim();
  assert.ok(rest.startsWith("if (process.isMainFrame) {") && rest.endsWith("}"));
  assert.doesNotMatch(rest.slice(0, -1), /^\}/m);
});

test("the engine of another copy of the app is left alone, whatever that copy calls itself", () => {
  const engine = "/Applications/jidai-agent.app/Contents/Resources/sidecars/jidai-engine serve --port 1";
  const rows = [{ pid: 10, ppid: 1, command: "jidai-agent" }, { pid: 11, ppid: 10, command: engine }, { pid: 12, ppid: 1, command: engine }, { pid: 13, ppid: 99, command: engine }, { pid: 20, ppid: 1, command: "jidai-agent" }, { pid: 21, ppid: 20, command: engine }];
  assert.deepEqual(orphanedPackagedSidecarPids(rows, { sidecarDirs: ["/Applications/jidai-agent.app/Contents/Resources/sidecars"], selfPid: 20 }), [12, 13, 21]);
});

test("a link that opens a window of its own never starts a file", async () => {
  const main = await read("./main.mjs");
  const handler = main.slice(main.indexOf("setWindowOpenHandler("), main.indexOf('webContents.on("did-create-window"'));
  assert.doesNotMatch(handler, /shell\.openPath/);
  assert.match(handler, /showItemInFolder/);
  assert.equal([...main.matchAll(/if \(isOwnPage\(url\)\) return;/g)].length, 2);
  // It is the first to touch ipcMain: what listens earlier would listen to everybody.
  assert.ok(main.indexOf("listenToOwnPageOnly(ipcMain, isOwnPage)") < main.search(/ipcMain\.(?:on|handle)\(/));
});

test("nobody can start the app as a plain Node, and no link from outside opens anything in it", async () => {
  const pack = await read("../electron-builder.base.yml");
  assert.match(pack, /runAsNode: false/);
  assert.match(pack, /enableNodeOptionsEnvironmentVariable: false/);
  assert.doesNotMatch(pack, /^protocols:/m);
  assert.doesNotMatch(await read("./main.mjs"), /setAsDefaultProtocolClient|open-url/);
});
