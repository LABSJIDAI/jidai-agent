import { afterEach, expect, test } from "bun:test";
import { desktopFetchViaMain } from "../src/app/lib/desktop";

const originalWindow = globalThis.window;
afterEach(() => Object.defineProperty(globalThis, "window", { configurable: true, value: originalWindow }));
const body = JSON.stringify({ client_id: "jidai-desktop", device_code: "fixture-private-code" });

test("ordinary POSTs including device-looking requests require explicit cancellation opt-in", async () => {
  const calls: Array<{ transferId?: string; redirect?: string; cancellable?: boolean }> = [];
  Object.defineProperty(globalThis, "window", { configurable: true, value: { __JIDAI_ELECTRON__: {
    invokeDesktop: async (_command: string, _url: string, init: typeof calls[number]) => {
      calls.push(init);
      return { status: 200, statusText: "OK", headers: [], body: "true" };
    },
  } } });
  for (const [path, requestBody] of [
    ["/api/auth/device/code", body],
    ["/api/auth/device/token", body],
    ["/api/auth/device/token", JSON.stringify({ client_id: "jidai-cli" })],
    ["/api/auth/device/token", JSON.stringify({ client_id: "jidai-engine-plugin" })],
    ["/api/auth/device/token", "not-json"],
    ["/api/auth/device/token/extra", body],
    ["/session/ses_fixture/prompt_async", body],
    ["/session/ses_fixture/command", body],
  ]) {
    await desktopFetchViaMain(`https://api.example.test${path}`, { method: "POST", body: requestBody, signal: new AbortController().signal });
    expect(calls.at(-1)?.transferId).toBeUndefined();
    expect(calls.at(-1)?.cancellable).toBe(false);
    expect(calls.at(-1)?.redirect).toBeUndefined();
  }
  const request = new Request("https://api.example.test/api/auth/device/code", { method: "POST", body, redirect: "error", signal: new AbortController().signal });
  await desktopFetchViaMain(request);
  expect(calls.at(-1)).toMatchObject({ cancellable: false, redirect: "error" });
  expect(calls.at(-1)?.transferId).toBeUndefined();
  await desktopFetchViaMain(request, { cancellable: true });
  expect(calls.at(-1)).toMatchObject({ transferId: expect.any(String), cancellable: true, redirect: "error" });
  await desktopFetchViaMain("https://api.example.test/ordinary?query=value", { method: "POST", body: "not-json", cancellable: true, signal: new AbortController().signal });
  expect(calls.at(-1)).toMatchObject({ transferId: expect.any(String), cancellable: true });
});

test("GET/PATCH and existing Stop/permission callers keep cancellation with query strings", async () => {
  const calls: Array<{ url: string; init: { transferId?: string; cancellable?: boolean } }> = [];
  Object.defineProperty(globalThis, "window", { configurable: true, value: { __JIDAI_ELECTRON__: {
    invokeDesktop: async (_command: string, url: string, init: typeof calls[number]["init"]) => {
      calls.push({ url, init });
      return { status: 200, statusText: "OK", headers: [], body: "true" };
    },
  } } });
  for (const [method, path] of [
    ["GET", "/session/ses_fixture"],
    ["PATCH", "/session/ses_fixture"],
    ["POST", "/session/ses_fixture/abort"],
    ["POST", "/permission/per_fixture/reply"],
  ]) {
    const url = `https://api.example.test${path}?directory=%2Ffixture`;
    await desktopFetchViaMain(url, { method, signal: new AbortController().signal });
    expect(calls.at(-1)).toMatchObject({ url, init: { cancellable: true, transferId: expect.any(String) } });
  }
});
