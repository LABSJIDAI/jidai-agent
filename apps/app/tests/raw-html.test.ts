import { expect, test } from "bun:test";
import { plainHtml } from "../src/components/markdown/raw-html";
import { fencedPage, leadsTo, needsTheWeb } from "../src/react-app/domains/session/artifacts/fenced-page";

test("HTML in an answer can't lie over anything, press anything or pass for a part of the app", () => {
  expect(plainHtml(`<div style="position:fixed;inset:0;z-index:2147483647;pointer-events:none;color:red" class="fixed z-50 bg-background">ls</div>`)).toBe(`<div style="color:red">ls</div>`);
  expect(plainHtml(`<div data-jidai-code-block data-jidai-code-run="touch x"><pre><code>ls</code></pre></div>`)).toBe("<div><pre><code>ls</code></pre></div>");
  expect(plainHtml(`<label for="go-on">Click</label><button popovertarget="x">b</button><dialog open popover id="x">over</dialog>`)).toBe("Clickbover");
  expect(plainHtml(`<p role="dialog" tabindex="0" onclick="x()" aria-modal="true" aria-label="A" hidden inert>t</p>`)).toBe(`<p aria-label="A">t</p>`);
  // Written so that somebody could read it differently.
  for (const odd of [`<div/class="fixed">`, `<div\nCLASS='fixed'>`, `<div class=fixed>`, `<div class="a"class="fixed">`, `<DIV title="x"style="position:fixed">`, `<div style="position:&#102;ixed">`, `<div style="p\\6fsition:fixed">`, `<div style="color:red;/**/position:fixed">`])
    expect(plainHtml(odd)).not.toMatch(/fixed|class|position/i);
  expect(plainHtml(`<svg><title><img class="fixed" src=x></title><style>*{position:fixed}</style></svg>a < b`)).toBe("<svg></svg>a &lt; b");
});

test("what can only be read stays", () => {
  for (const kept of [
    `<table><tr><td align="right" colspan="2" style="background-color:#eee; padding:4px 8px">1</td></tr></table>`, `<details open=""><summary>More</summary>text</details>`, `<kbd>⌘</kbd> and <sub>2</sub>`,
    `<a href="https://example.com/?a=1&amp;b=2" title="x">y</a>`, `<td>`, `</div>`, `<br/>`,
  ]) expect(plainHtml(kept)).toBe(kept);
  // A drawing finds its own parts again, and none of the app's.
  expect(plainHtml(`<svg viewBox="0 0 9 9"><defs><linearGradient id="g"/></defs><rect fill="url(#g)" width="9"/></svg>`))
    .toBe(`<svg viewbox="0 0 9 9"><defs><lineargradient id="said-g"/></defs><rect fill="url(#said-g)" width="9"/></svg>`);
});

test("a preview gets its rules before anything else in the file, and after the doctype", () => {
  const page = fencedPage("<!-- a -->\n<!DOCTYPE html><html><script>1</script></html>");
  expect(page).toMatch(/^<!-- a -->\n<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="default-src 'none';[^"]*require-trusted-types-for 'script'"><script>[^<]*<\/script><html>/);
  expect(fencedPage("<b>x</b>")).toStartWith("<meta ");
  expect(fencedPage("<!--<!doctype html>--><b>x</b>")).toStartWith("<meta ");
  expect(page).not.toMatch(/127\.0\.0\.1|localhost|https?:/);
});

test("a page can only say where on the web it leads", () => {
  expect(leadsTo("jidai-preview-link https://example.com/?a=1")).toBe("https://example.com/?a=1");
  for (const other of ["https://example.com", "jidai-preview-link file:///etc/passwd", "jidai-preview-link javascript:alert(1)", { url: "https://example.com" }, null]) expect(leadsTo(other)).toBeNull();
});

test("it is said when a page counts on the web", () => {
  for (const yes of [`<script src="https://cdn.example/chart.js"></script>`, `<link rel="stylesheet" href="//fonts.example/a.css">`, `<img alt="a" src='http://a.example/b.png'>`, `<style>@import url("https://a.example/x.css")</style>`, `<script type="module">import x from "https://esm.example/x"</script>`]) expect(needsTheWeb(yes)).toBe(true);
  for (const no of [`<a href="https://example.com">x</a>`, `<img src="data:image/png;base64,AA">`, `<script>const page = "https://example.com"</script>`, `<link rel="canonical" href="https://example.com">`]) expect(needsTheWeb(no)).toBe(false);
});
