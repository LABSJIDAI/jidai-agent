import fuzzysort from "fuzzysort";
import type { SlashCommandOption } from "@/app/types";

const SLASH_COMMAND_QUERY_RE = /^\/([A-Za-z0-9_-]*)$/;
const SLASH_COMMAND_INVOCATION_RE = /^\/([A-Za-z0-9_-]+)(?:[ \t]+([\s\S]*))?$/;

export function getSlashCommandQuery(value: string) {
  const match = value.match(SLASH_COMMAND_QUERY_RE);
  return match ? match[1] : null;
}

export type SlashTrigger = { query: string; offset: number };

export function slashTriggerAtCaret(text: string, caret: number) {
  const before = text.slice(0, caret);
  const offset = before.lastIndexOf("/");
  if (offset < 0 || (offset > 0 && !/\s/.test(text[offset - 1]))) return null;
  const query = before.slice(offset + 1);
  if (/^\s/.test(query) || /[\r\n]/.test(query)) return null;

  const restOfWord = text.slice(caret).match(/^\S*/)?.[0] ?? "";
  if (restOfWord.includes("/")) return null;
  return { query, offset, end: caret + restOfWord.length };
}

function normalizeSlashSearch(value: string) {
  return value.replace(/[-_\s]+/g, " ").trim();
}

export function filterSlashCommands(items: SlashCommandOption[], trigger: SlashTrigger, limit = 8) {
  const eligible = trigger.offset === 0 ? items : items.filter((item) => item.source === "skill");
  const query = normalizeSlashSearch(trigger.query);
  if (!query) return eligible.slice(0, limit);
  const keys = [
    (item: SlashCommandOption) => normalizeSlashSearch(item.name),
  ];
  if (!/\s/.test(trigger.query)) keys.push((item) => item.description ?? "");
  return fuzzysort.go(query, eligible, { keys, limit }).map((entry) => entry.obj);
}

export function parseSlashCommandInvocation(value: string) {
  const match = value.trim().match(SLASH_COMMAND_INVOCATION_RE);
  if (!match) return null;
  const name = match[1];
  if (!name) return null;
  return { name, arguments: match[2] ?? "" };
}
