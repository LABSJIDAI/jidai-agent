import { existsSync, readFileSync } from "node:fs";

/** The engine these tests run with: ours, the one the app carries. Without one they are skipped (docs/ENGINE.md says how to get it). */
export const ENGINE: string | undefined = (() => {
  const settings = new URL("../../../../app/local.env", import.meta.url);
  const written = existsSync(settings) ? /^JIDAI_ENGINE=(.+)$/m.exec(readFileSync(settings, "utf8"))?.[1]?.replace(/^["']|["']$/g, "") : undefined;
  const path = process.env.JIDAI_TEST_ENGINE2 ?? process.env.JIDAI_ENGINE ?? written;
  return path && existsSync(path) ? path : undefined;
})();
