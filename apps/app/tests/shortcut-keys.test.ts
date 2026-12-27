import { expect, test } from "bun:test";

import { formatChord } from "../src/react-app/domains/shortcuts/shortcut-keys";

test("a chord is written the way each system writes it", () => {
  expect(formatChord("Mod+Alt+D", "macos")).toBe("⌥⌘D");
  expect(formatChord("Mod+Alt+D", "other")).toBe("Ctrl+Alt+D");
});
