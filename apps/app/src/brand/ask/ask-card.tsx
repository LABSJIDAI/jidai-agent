/** @jsxImportSource react */
import { Fragment, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import type { PendingPermission } from "@/app/types";
import { revealHidden } from "@/react-app/domains/session/computer/private-value-why";

/** What the server wrote for the person to decide on: a question, what exactly will happen, and what the button says. */
export type OwnCard = { ask: string; lines: [string, string][]; text: string; yes: string };

export function ownCard(metadata: Record<string, unknown> | undefined): OwnCard | null {
  const card = metadata?.card;
  if (!card || typeof card !== "object" || !("ask" in card) || typeof card.ask !== "string" || !card.ask) return null;
  const said = card as Record<string, unknown>;
  const lines = Array.isArray(said.lines)
    ? said.lines.filter((line): line is [string, string] => Array.isArray(line) && line.length === 2 && line.every((part) => typeof part === "string"))
    : [];
  return { ask: card.ask, lines, text: typeof said.text === "string" ? said.text : "", yes: typeof said.yes === "string" && said.yes ? said.yes : t("session.allow_once") };
}

/** Many empty lines, or many spaces, would push what comes after them out of sight. In a change each line has a sign before it. */
export const withoutGaps = (text: string) => text
  .replace(/[^\S\n]{60,}/g, (gap) => ` [${gap.length} spaces] `)
  .replace(/\n(?:[+-]?[^\S\n]*\n){4,}/g, (gap) => `\n\n[${gap.split("\n").length - 2} empty lines]\n\n`);

/** Everything that is there to be seen, also what somebody hid in it. */
function Plain({ children }: { children: string }) {
  return <>{withoutGaps(children).split("\n").map((line, index) => <Fragment key={index}>{index > 0 ? "\n" : null}{revealHidden(line, false).parts}</Fragment>)}</>;
}

/** So long that not all of it is seen at once. */
const isLong = (text: string) => text.split("\n").length > 11 || text.length > 900;
export function Long({ children }: { children: string }) {
  return isLong(children) ? <div data-ask-long="" className="text-[13px] leading-[19px] text-muted-foreground">{t("ask.long")}</div> : null;
}

export function Exact({ children, title }: { children: string; title?: string }) {
  return (
    <code dir="ltr" title={title} tabIndex={0}
      className="block max-h-[32dvh] overflow-auto whitespace-pre-wrap rounded-[13px] bg-foreground/[.06] px-3.5 py-2.5 font-mono text-[13px] leading-[21px] text-foreground outline-none wrap-anywhere focus-visible:ring-2 focus-visible:ring-ring">
      <Plain>{children}</Plain>
    </code>
  );
}

const QUIET = new Set(["action", "save", "card", "why", "computer", "command", "cwd", "description", "tool", "format", "files", "diff"]);

/** What would be written: the lines that come and go, and those around them. The rest of a patch is for programs. */
export function changedLines(metadata: Record<string, unknown>): string {
  const files = Array.isArray(metadata.files) ? metadata.files : [];
  return files.flatMap((file: unknown) => {
    const patch = file && typeof file === "object" && "patch" in file && typeof file.patch === "string" ? file.patch : "";
    const body = patch.split("\n");
    const from = body.findIndex((line) => line.startsWith("@@"));
    return from < 0 ? [] : body.slice(from + 1).map((line) => line.startsWith("@@") ? "…" : line).filter((line) => !line.startsWith("\\ "));
  }).join("\n").trimEnd();
}

/** The rest of what a tool was given, in lines instead of code, as far as it can be said in one. */
function given(metadata: Record<string, unknown>, shown: string): [string, string][] {
  const inside = metadata.input && typeof metadata.input === "object" && !Array.isArray(metadata.input) ? metadata.input as Record<string, unknown> : metadata;
  return Object.entries(inside).flatMap(([name, value]): [string, string][] => {
    if (QUIET.has(name) || value === null || value === undefined || value === "" || value === shown) return [];
    return [[name.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase(), typeof value === "string" ? value : JSON.stringify(value)]];
  });
}

function Lines({ lines }: { lines: [string, string][] }) {
  if (!lines.length) return null;
  return (
    <dl className="grid max-h-[24dvh] grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 overflow-y-auto text-[16px] leading-[24px]">
      {lines.map(([name, value]) => <Fragment key={name}><dt className="text-muted-foreground">{name}</dt><dd className="whitespace-pre-wrap wrap-anywhere"><Plain>{value}</Plain></dd></Fragment>)}
    </dl>
  );
}

/** The first word of a command that can't be taken back. It isn't a list of all that is dangerous: whatever isn't on it is asked about as well. */
const NO_WAY_BACK = new Set(["rm", "rmdir", "unlink", "shred", "srm", "mv", "dd", "truncate", "sudo", "su", "doas", "kill", "killall", "pkill", "chmod", "chown", "diskutil", "launchctl", "defaults", "crontab", "find", "xargs", "env", "sh", "bash", "zsh"]);
export const cannotBeUndone = (covers: string) => NO_WAY_BACK.has(covers.trim().split(/\s+/)[0].split("/").at(-1) ?? "");

/**
 * The agent stands still until the person has answered. It asks in one sentence and shows the very thing that would happen:
 * the command, the folder, the whole letter. Orange is on this screen only here.
 */
export function AskCard({ permission, title, message, source, disabled, always, onAnswer }: {
  permission: PendingPermission;
  title: string;
  message?: ReactNode;
  source?: string;
  disabled?: boolean;
  /** What an "always" would cover. Without it there is none. */
  always: string[] | null;
  onAnswer: (reply: "once" | "always" | "reject") => void;
}) {
  const metadata = permission.metadata ?? {};
  const card = ownCard(metadata);
  const words = (name: string) => typeof metadata[name] === "string" ? (metadata[name] as string).trim() : "";
  const patterns = permission.patterns.filter((pattern) => pattern.trim()).join("\n");
  const command = permission.permission === "shell" || permission.permission === "bash";
  const thing = command ? words("command") || patterns : patterns;
  const why = words("why");
  const change = permission.permission === "edit" ? changedLines(metadata) : "";
  // In its folder it writes without a question. A file that is asked about tells other programs what to do or lies elsewhere, so each is seen for itself.
  // What deletes, moves or rules over the computer is asked about each time as well: an "always" for it would cover every file it ever names.
  const once = command && (always ?? []).some(cannotBeUndone);
  const forGood = permission.permission === "edit" || once ? null : always;
  return (
    <div data-permission-approval="" role="group" aria-label={card?.ask ?? title} className="flex flex-col gap-3 pb-3">
      <div className="min-w-0">
        <div className="min-w-0">
          <div className="text-[31px] font-semibold leading-[38px] tracking-[-0.026em] wrap-anywhere">{card?.ask ?? title}</div>
          {card ? null : <div className="mt-1 text-[16.5px] leading-[25px] text-muted-foreground">{why || (command && words("description")) || message}</div>}
          {source ? <div data-permission-source="child-session" className="mt-0.5 text-[13.5px] leading-5 text-muted-foreground">{t("session.permission_requested_by", { session: source })}</div> : null}
        </div>
      </div>
      <div className="flex flex-col gap-3 empty:hidden">
        {card ? <>
          <Lines lines={card.lines} />
          {card.text ? <div tabIndex={0} className="max-h-[32dvh] overflow-y-auto whitespace-pre-wrap text-[17.5px] leading-[27px] outline-none wrap-anywhere focus-visible:ring-2 focus-visible:ring-ring"><Plain>{card.text}</Plain></div> : null}
          <Long>{card.text}</Long>
        </> : <>
          {thing && thing !== "*" ? <><Exact title={patterns}>{thing}</Exact><Long>{thing}</Long></> : null}
          {command && words("cwd") ? <div className="truncate text-[13px] text-muted-foreground" title={words("cwd")}>{t("ask.in_folder", { folder: words("cwd") })}</div> : null}
          {change ? <><Exact>{change}</Exact><Long>{change}</Long></> : null}
          <Lines lines={given(metadata, thing)} />
        </>}
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button type="button" onClick={() => onAnswer("once")} disabled={disabled} className="h-11 rounded-[12px] bg-[var(--sun)] px-6 text-[16.5px] font-semibold text-[var(--on-sun)] hover:bg-[var(--sun)] hover:brightness-105">{card?.yes ?? t("session.allow_once")}</Button>
        {forGood?.length ? <Button type="button" variant="outline" className="h-11 rounded-[12px] bg-transparent px-5 text-[16px]" onClick={() => onAnswer("always")} disabled={disabled}>{t("session.allow_always")}</Button> : null}
        <Button type="button" variant="ghost" className="h-11 rounded-[12px] px-5 text-[16.5px]" onClick={() => onAnswer("reject")} disabled={disabled}>{t("session.deny")}</Button>
        {forGood?.length ? (
          <div data-permission-for-good="" className="basis-full pt-0.5 text-[13px] leading-[19px] text-muted-foreground wrap-anywhere">
            {t("session.allow_always_note", { what: [...new Set(forGood)].map((value) => value === "*" ? t(permission.permission === "read" ? "permissions.always_keys" : "permissions.always_everything") : value).join(", ") })}
          </div>
        ) : once ? <div className="basis-full pt-0.5 text-[13px] leading-[19px] text-muted-foreground">{t("ask.each_time")}</div> : null}
      </div>
    </div>
  );
}
