import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { Home, type HomeState } from "../src/brand/home/home";
import { dayWord } from "../src/brand/home/later";

const now = new Date(2026, 11, 27, 9, 41).getTime();
const one = (id: string, title: string, at = now) => ({ id, workspaceId: "w", title, at });
const page = (state: Partial<HomeState>, first?: () => void) => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}>
    <Home state={{ waiting: [], working: [], lately: [], open: () => undefined, client: null, workspaceId: null, ...state }} first={first} begin={[{ title: "Write a letter", description: "You read it first.", start: () => undefined }]}>
      <div id="write" />
    </Home>
  </QueryClientProvider>);

test("a day is told in one word beside each thing", () => {
  expect(dayWord(new Date(2026, 11, 27, 8, 5).getTime(), now)).toMatch(/8:05/);
  expect(dayWord(new Date(2026, 11, 26, 23, 0).getTime(), now)).toBe("Yesterday");
  expect(dayWord(new Date(2026, 11, 28, 0, 1).getTime(), now)).toBe("Tomorrow");
  expect(dayWord(new Date(2026, 11, 29, 8, 15).getTime(), now)).toMatch(/^Tue/);
  expect(dayWord(new Date(2027, 2, 12, 9, 0).getTime(), now)).toMatch(/2027/);
});

test("what was stands before now with the latest next to it, and what waits stands on the band and nowhere else", () => {
  const html = page({ waiting: [one("a", "Money back")], working: [one("b", "Three hotels")], lately: [one("c", "The latest"), one("a", "Money back"), one("b", "Three hotels"), one("d", "Before that")] });
  const [before, band] = [html.slice(0, html.indexOf("data-now=")), html.slice(html.indexOf("data-now="))];
  expect(before.indexOf("Before that")).toBeLessThan(before.indexOf("The latest"));
  expect(before).not.toContain("Money back");
  expect(before).not.toContain("Three hotels");
  expect(band.indexOf("Money back")).toBeLessThan(band.indexOf("Three hotels"));
  expect(band.indexOf("Three hotels")).toBeLessThan(band.indexOf('id="write"'));
});

test("without a model the band says so before anything can be written", () => {
  const html = page({}, () => undefined);
  expect(html.indexOf("Connect a model")).toBeGreaterThan(-1);
  expect(html.indexOf("Connect a model")).toBeLessThan(html.indexOf('id="write"'));
  expect(page({})).not.toContain("Connect a model");
});

/** Brightness against brightness, as the rules for readable pages count it. */
const light = (hex: string) => [1, 3, 5].map((n) => parseInt(hex.slice(n, n + 2), 16) / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((sum, v, n) => sum + v * [0.2126, 0.7152, 0.0722][n], 0);
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test("everything can be read, by day and by night, on the paper, on the band and on the button", () => {
  const css = readFileSync(new URL("../src/brand/brand.css", import.meta.url), "utf8");
  const [day, night] = [css.slice(css.indexOf(":root:root {")), css.slice(css.indexOf('[data-theme="dark"][data-theme="dark"] {'))];
  const read = (part: string, name: string) => part.match(new RegExp(`--${name}: (#[0-9a-f]{6})`))![1];
  for (const part of [day, night]) {
    expect(contrast(read(part, "paper-12"), read(part, "paper-1"))).toBeGreaterThan(12);
    expect(contrast(read(part, "paper-10"), read(part, "paper-1"))).toBeGreaterThan(4.5);
    expect(contrast("#ffffff", read(part, "now"))).toBeGreaterThan(6);
    expect(contrast(read(day, "now-soft"), read(part, "now"))).toBeGreaterThan(4.5);
    expect(contrast(read(part, "paper-10"), read(part, "field"))).toBeGreaterThan(4.5);
  }
  expect(contrast(read(day, "on-sun"), read(day, "sun"))).toBeGreaterThan(7);
  // The canvas draws the same band as the sheet of styles.
  const gecko = readFileSync(new URL("../src/brand/gecko.js", import.meta.url), "utf8");
  for (const part of [day, night]) { expect(gecko.toLowerCase()).toContain(read(part, "now")); expect(gecko.toLowerCase()).toContain(read(part, "paper-1")); }
});
