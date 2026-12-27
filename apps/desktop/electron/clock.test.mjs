import assert from "node:assert/strict";
import test from "node:test";
import { englishOf, ofThisMac } from "./clock.mjs";

test("the window is English everywhere, and its clock is the computer's", () => {
  for (const [locale, english] of [["en_TR", "en-GB"], ["tr_TR", "en-GB"], ["de_DE", "en-GB"], ["en_GB", "en-GB"], ["en_US", "en-US"], ["en_US@rg=trzzzz", "en-US"], ["ar_EG", "en-US"], ["tr_TR.UTF-8", "en-GB"], ["", "en-US"], [undefined, "en-US"], ["nonsense!", "en-US"]]) {
    assert.equal(englishOf({ locale }), english, String(locale));
  }
  assert.equal(englishOf({ locale: "en_US", force24: true }), "en-GB");
  assert.equal(englishOf({ locale: "tr_TR", force12: true }), "en-US");
  assert.equal(new Date(2026, 11, 29, 20, 15).toLocaleTimeString(englishOf({ locale: "tr_TR" }), { hour: "numeric", minute: "2-digit" }), "20:15");
});

test("a Mac that doesn't answer is taken for one that says nothing", () => {
  assert.equal(englishOf(ofThisMac({ getUserDefault: () => { throw new Error("no"); } })), "en-US");
  assert.equal(englishOf(ofThisMac({ getUserDefault: (name) => (name === "AppleLocale" ? "en_TR" : false) })), "en-GB");
});
