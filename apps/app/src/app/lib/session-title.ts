import { t } from "../../i18n";

export const DEFAULT_SESSION_TITLE = "New conversation";

/** What the engine calls a conversation until it has a name of its own, and what an earlier build of ours called it. */
const GENERATED_SESSION_TITLE_PREFIXES = ["New session - ", `${DEFAULT_SESSION_TITLE} - `];

export function isGeneratedSessionTitle(title: string | null | undefined) {
  const trimmed = title?.trim() ?? "";
  const prefix = GENERATED_SESSION_TITLE_PREFIXES.find((one) => trimmed.startsWith(one));
  if (!prefix) return false;
  const suffix = trimmed.slice(prefix.length).trim();
  return Boolean(suffix) && Number.isFinite(Date.parse(suffix));
}

export function getDisplaySessionTitle(title: string | null | undefined) {
  const trimmed = title?.trim() ?? "";
  if (!trimmed || isGeneratedSessionTitle(trimmed)) return t("session.default_title");
  return trimmed;
}
