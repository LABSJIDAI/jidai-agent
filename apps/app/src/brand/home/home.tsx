/** @jsxImportSource react */
import type { ReactNode } from "react";

import type { JidaiLater, JidaiServerClient } from "@/app/lib/jidai-server";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ArrowRight, MoreHorizontal, Pause, Play, X, Zap } from "@/brand/icons";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";
import { Clock } from "./clock";
import { dayWord, laterOften, timeOf, useLater } from "./later";

export type HomeConversation = { id: string; workspaceId: string; title: string; at: number | null; folder?: string };
export type HomeState = {
  waiting: HomeConversation[];
  working: HomeConversation[];
  lately: HomeConversation[];
  open: (workspaceId: string, sessionId: string) => void;
  client: JidaiServerClient | null;
  workspaceId: string | null;
  /** To where Mail, Calendar and services are connected. */
  abilities?: () => void;
};
export type Beginning = { title: string; description: string; start: () => void };

const hello = (hour = new Date().getHours()) => t(hour < 5 || hour >= 18 ? "home.evening" : hour < 12 ? "home.morning" : "home.afternoon");

/** The column everything of a day stands in. The hours stand left of it. */
const COLUMN = "relative mx-auto w-full max-w-3xl px-4 md:px-10";

/** One thing of the day: when, what, and a word more where there is one. */
function Line({ when, title, more, onSelect, children }: { when?: string; title: string; more?: string; onSelect?: () => void; children?: ReactNode }) {
  const inside = <>
    <span className="block truncate text-[18.5px] font-medium leading-[27px] text-foreground">{title}</span>
    {more ? <span className="block truncate text-[15.5px] leading-[23px] text-muted-foreground">{more}</span> : null}
  </>;
  const look = "block min-w-0 flex-1 rounded-[10px] px-2.5 py-1.5 -mx-2.5 text-left outline-none";
  return (
    <li data-keep-off className="group/row relative flex items-center">
      {when ? <span className="day-time top-0.5 truncate text-[25px] leading-[33px] tracking-[-0.02em] tabular-nums text-muted-foreground">{when}</span> : null}
      {onSelect
        ? <button type="button" title={more ? `${title}, ${more}` : title} onClick={onSelect} className={cn(look, "transition-colors hover:bg-foreground/[.05] focus-visible:ring-2 focus-visible:ring-ring")}>{inside}</button>
        : <div className={look}>{inside}</div>}
      {when ? <span className="day-when shrink-0 ps-4 text-[14.5px] tabular-nums text-muted-foreground">{when}</span> : null}
      {children}
    </li>
  );
}

export function LaterMenu({ one, change, className }: { one: JidaiLater; change: ReturnType<typeof useLater>["change"]; className?: string }) {
  const act = (what: "pause" | "resume" | "run" | "cancel") => () => change.mutate({ id: one.id, what });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" className={className} aria-label={t("later.change", { name: one.name })}><MoreHorizontal /></Button>} />
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onClick={act("run")}><Zap className="size-4" />{t("later.run_now")}</DropdownMenuItem>
        {one.status === "paused"
          ? <DropdownMenuItem onClick={act("resume")}><Play className="size-4" />{t("later.resume")}</DropdownMenuItem>
          : <DropdownMenuItem onClick={act("pause")}><Pause className="size-4" />{t("later.pause")}</DropdownMenuItem>}
        <DropdownMenuItem variant="destructive" onClick={act("cancel")}><X className="size-4" />{t("later.cancel")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** What now needs the person: the one thing on the band that isn't blue. */
function Needs({ title, more, onSelect }: { title: string; more: string; onSelect?: () => void }) {
  return (
    <button type="button" data-keep-off onClick={onSelect}
      className="flex min-h-[54px] w-full min-w-0 items-center gap-4 rounded-[14px] bg-[var(--sun)] px-5 py-2.5 text-left text-[var(--on-sun)] outline-none transition-[filter] hover:brightness-105 focus-visible:ring-2 focus-visible:ring-white">
      <span className="min-w-0 truncate text-[17.5px] font-semibold leading-[25px]">{title}</span>
      <span className="min-w-24 flex-1 shrink-[9999] truncate text-end text-[15.5px] leading-[23px]">{more}</span>
      <ArrowRight className="size-3.5 shrink-0" />
    </button>
  );
}

const MOST = 3;

/**
 * The first page is a day. What was stands above, the latest nearest to now; now is the band with everything that needs the person and
 * the place to write; what comes stands below. What there is nothing of isn't there.
 */
export function Home({ state, first, hidden, begin, children }: {
  state?: HomeState;
  /** Without a model nothing can be asked. This connects one. */
  first?: () => void;
  /** Somebody writes: only now is left. */
  hidden?: boolean;
  begin: Beginning[];
  children: ReactNode;
}) {
  const later = useLater(state?.client, state?.workspaceId);
  const waiting = state?.waiting ?? [];
  const working = state?.working ?? [];
  const busy = new Set([...waiting, ...working].map((one) => one.id));
  const before = (state?.lately ?? []).filter((one) => !busy.has(one.id)).slice(0, 4).reverse();
  const after = later.list.slice(0, 4);
  const starts = before.length > 2 || after.length > 2 ? [] : begin;
  return (
    <div data-day data-now-pane className="flex min-h-full flex-col">
      <div className="flex flex-auto flex-col justify-end pt-3">
        {before.length && !hidden ? (
          <section aria-label={t("home.lately")} className={cn(COLUMN, "pb-14")}>
            <ul className="space-y-1">{before.map((one) => <Line key={one.id} when={one.at ? dayWord(one.at) : undefined} title={one.title} more={one.folder} onSelect={() => state?.open(one.workspaceId, one.id)} />)}</ul>
          </section>
        ) : null}
      </div>
      <section data-now data-empty-greeting aria-label={t("home.now")} className="shrink-0 py-9">
        <div className={COLUMN}>
          <div className="relative"><div className="day-time -top-0.5"><Clock /></div></div>
          <div data-keep-off className="w-fit max-w-full">
            <h1 className="text-[36px] font-semibold leading-[44px] tracking-[-0.03em] text-foreground">{hello()}</h1>
            {first || !waiting.length ? <p className="mt-0.5 text-[17px] leading-[26px] text-muted-foreground">{t(first ? "home.first" : working.length ? "home.at_work" : "home.nothing_waits")}</p> : null}
          </div>
          <div className="mt-5 space-y-2.5">
            {first ? <Needs title={t("home.connect_model")} more={t("home.connect_model_text")} onSelect={first} /> : null}
            {waiting.slice(0, MOST).map((one) => <Needs key={one.id} title={one.title} more={t("home.waits")} onSelect={() => state?.open(one.workspaceId, one.id)} />)}
            {working.slice(0, MOST).map((one) => (
              <button key={one.id} type="button" data-keep-off onClick={() => state?.open(one.workspaceId, one.id)}
                className="flex min-h-[50px] w-full min-w-0 items-center gap-4 rounded-[14px] border border-border px-5 py-2 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
                <span className="min-w-0 flex-1 truncate text-[17px] font-medium leading-[25px] text-foreground">{one.title}</span>
                <span className="shrink-0 text-[15px] text-muted-foreground">{t("home.works")}</span>
              </button>
            ))}
            {children}
          </div>
        </div>
      </section>
      <div className="flex-auto pb-6">
        {hidden ? null : <>
          {after.length ? (
            <section aria-label={t("home.later")} className={cn(COLUMN, "pt-14")}>
              <ul className="space-y-1">
                {after.map((one) => {
                  const often = laterOften(one);
                  const when = one.status === "paused" ? t("later.paused") : one.nextDueAt ? dayWord(one.nextDueAt) : undefined;
                  const time = one.status !== "paused" && one.nextDueAt ? timeOf(one.nextDueAt) : "";
                  return (
                    <Line key={one.id} when={when} title={one.name} more={often || (time !== when ? time : "") || undefined}>
                      <LaterMenu one={one} change={later.change} className="absolute right-0 bg-background opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 data-popup-open:opacity-100" />
                    </Line>
                  );
                })}
              </ul>
            </section>
          ) : null}
          {starts.length ? (
            <section aria-label={t("home.begin")} className={cn(COLUMN, after.length ? "pt-8" : "pt-14")}>
              <ul className="space-y-1">{starts.map((one, n) => <Line key={one.title} when={n ? undefined : t("home.begin")} title={one.title} more={one.description} onSelect={one.start} />)}</ul>
            </section>
          ) : null}
        </>}
      </div>
    </div>
  );
}
