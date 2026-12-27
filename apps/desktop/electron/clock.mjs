/** The window speaks English. Whether its evening is 20:00 or 8:00 PM, and its date 29 Dec or Dec 29, is how this computer has it. */
export function englishOf({ locale, force24 = false, force12 = false } = {}) {
  if (force24) return "en-GB";
  if (force12) return "en-US";
  try {
    const region = new Intl.Locale(String(locale).split(/[@.]/)[0].replaceAll("_", "-")).region;
    // By the place alone: somebody in Türkiye who reads English still has a clock with 24 hours.
    const [usual] = region ? new Intl.Locale(`und-${region}`).getHourCycles() : [];
    return usual?.startsWith("h2") ? "en-GB" : "en-US";
  } catch {
    return "en-US";
  }
}

/** What macOS was told. It can be read before the app is ready, which is when the language has to be set. */
export function ofThisMac(preferences) {
  const read = (name, kind) => {
    try {
      return preferences.getUserDefault(name, kind);
    } catch {
      return undefined;
    }
  };
  return { locale: read("AppleLocale", "string"), force24: read("AppleICUForce24HourTime", "boolean"), force12: read("AppleICUForce12HourTime", "boolean") };
}
