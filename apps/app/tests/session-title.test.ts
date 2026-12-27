import { describe, expect, test } from "bun:test";

import { getDisplaySessionTitle, isGeneratedSessionTitle } from "../src/app/lib/session-title";

describe("the name of a conversation", () => {
  test("a stand-in for a name is never shown", () => {
    for (const title of ["New session - 2026-12-26T21:07:59.172Z", "New conversation - 2026-12-26T21:07:59.172Z", "", "  ", null, undefined]) {
      expect(getDisplaySessionTitle(title)).toBe("New conversation");
    }
    expect(isGeneratedSessionTitle("New session - 2026-12-26T21:07:59.172Z")).toBe(true);
  });

  test("a name somebody gave stays", () => {
    for (const title of ["Money back for the flight", "New session - with Maria", "New session"]) expect(getDisplaySessionTitle(title)).toBe(title);
  });
});
