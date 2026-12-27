import en from "./locales/en";

/** The window speaks English. How a date and a time are written comes from the computer: main sets this window's English by it (`clock.mjs`). */
export const currentLocale = (): string =>
  typeof navigator !== "undefined" && /^en\b/i.test(navigator.language ?? "") ? navigator.language : "en";

const WORDS: Record<string, string> = en;
const plural = new Intl.PluralRules("en");

const keyForCount = (key: string, count: number): string =>
  [...(count === 0 ? [`${key}_zero`] : []), `${key}_${plural.select(count)}`, `${key}_other`].find((one) => WORDS[one]) ?? key;

/** What stands under this name, with its {gaps} filled. A name nobody gave words to is returned as it is, so that a test sees it. */
export const t = (key: string, params?: Record<string, string | number>): string => {
  const words = WORDS[typeof params?.count === "number" ? keyForCount(key, params.count) : key];
  if (!words) return key;
  return Object.entries(params ?? {}).reduce((out, [gap, value]) => out.split(`{${gap}}`).join(String(value)), words);
};
