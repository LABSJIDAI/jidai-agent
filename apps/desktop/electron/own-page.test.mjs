import assert from "node:assert/strict";
import { test } from "node:test";

import { createOwnPage, listenToOwnPageOnly } from "./own-page.mjs";

const PAGE = "file:///Applications/jidai-agent.app/Contents/Resources/app-dist/index.html";

test("the window's own page is one file, with any place in it", () => {
  const own = createOwnPage(PAGE);
  for (const url of [PAGE, `${PAGE}#/settings/general`, `${PAGE}?a=1`]) assert.equal(own(url), true, url);
  for (const url of ["file:///Users/somebody/Jidai%20Chat/report.html", "file:///Applications/jidai-agent.app/Contents/Resources/app-dist/other.html", "file://evil.example/Applications/jidai-agent.app/Contents/Resources/app-dist/index.html",
    "data:text/html,x", "about:blank", "blob:null/1", "http://127.0.0.1:1234/", "https://evil.example/index.html", "", null, undefined]) assert.equal(own(url), false, String(url));
});

test("while it is worked on it is one address, and no other port of this computer", () => {
  const own = createOwnPage("http://localhost:5173/");
  assert.equal(own("http://localhost:5173/settings"), true);
  assert.equal(own("http://localhost:5174/"), false);
  assert.equal(own(PAGE), false);
});

test("nobody but that page is listened to", async () => {
  const heard = {};
  const ipcMain = { handle: (channel, f) => { heard[channel] = f; }, handleOnce: (channel, f) => { heard[channel] = f; }, on: (channel, f) => { heard[channel] = f; return ipcMain; } };
  listenToOwnPageOnly(ipcMain, createOwnPage(PAGE));
  ipcMain.handle("jidai:terminal:create", (_event, a) => `made ${a}`);
  ipcMain.on("jidai:window-in-view-sync", (event) => { event.returnValue = true; });
  ipcMain.on("jidai:webmcp:tools-changed", () => { heard.foreign = true; });
  const from = (url, parent = null) => ({ senderFrame: { url, parent } });
  assert.equal(heard["jidai:terminal:create"](from(PAGE), 1), "made 1");
  for (const event of [from("file:///Users/somebody/report.html"), from(PAGE, {}), from("https://evil.example/"), { senderFrame: null }]) {
    assert.throws(() => heard["jidai:terminal:create"](event, 1), /own page/);
    heard["jidai:window-in-view-sync"](event);
    assert.equal(event.returnValue, null);
  }
  heard["jidai:webmcp:tools-changed"](from("https://example.com/"));
  assert.equal(heard.foreign, true);
});
