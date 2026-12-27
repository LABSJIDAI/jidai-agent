import { afterAll, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

const ownedDom = typeof window === "undefined";
if (ownedDom) GlobalRegistrator.register({ url: "http://localhost/" });
const { settingsTabs } = await import("../src/react-app/domains/settings/shell/settings-page");
const { buildCommandPaletteSettingsItems } = await import("../src/react-app/shell/command-palette-settings");

afterAll(async () => {
  if (ownedDom) await GlobalRegistrator.unregister();
});

const all = (developer: boolean, options?: { desktop?: boolean }) => Object.values(settingsTabs(developer, { autoUpdate: false }, options)).flat();

test("settings always offer Import and what is set for later", () => {
  expect(all(false)).toContain("import");
  expect(all(false)).toContain("later");
  expect(all(false)[0]).toBe("general");
});

test("Computer use settings follow the native shell, without a feature lookup", () => {
  expect(all(false)).not.toContain("computer");
  expect(all(false, { desktop: false })).not.toContain("computer");
  expect(all(false, { desktop: true })).toContain("computer");
});

test("the settings command palette offers the same Import destination", () => {
  const items = buildCommandPaletteSettingsItems({
    developerMode: false,
    capabilities: { autoUpdate: false },
    onOpenSettings: () => {},
    onOpenExtensions: () => {},
  });
  expect(items.some((item) => item.id === "settings:import")).toBe(true);
});
