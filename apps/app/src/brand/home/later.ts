import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { JidaiLater, JidaiServerClient } from "@/app/lib/jidai-server";
import { t } from "@/i18n";

const day = (at: Date) => new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();

/** "14:30", "tomorrow 09:00", "tomorrow 09:00", "Mon 09:00", "12 Mar 09:00": as short as it can be said without doubt. */
export function whenText(at: number, now = Date.now(), bare = false): string {
  const date = new Date(at);
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const days = Math.round((day(date) - day(new Date(now))) / 864e5);
  if (days === 0) return bare ? time : t("later.today", { time });
  if (days === 1) return t("later.tomorrow", { time });
  if (days === -1) return t("later.yesterday", { time });
  if (days > 1 && days < 7) return `${date.toLocaleDateString(undefined, { weekday: "short" })} ${time}`;
  return `${date.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(date.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }) })} ${time}`;
}

export const timeOf = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** When, in one word that stands beside it: the time of today, or else the day. */
export function dayWord(at: number, now = Date.now()): string {
  const date = new Date(at);
  const days = Math.round((day(date) - day(new Date(now))) / 864e5);
  if (days === 0) return timeOf(at);
  if (days === 1) return t("later.only_tomorrow");
  if (days === -1) return t("later.only_yesterday");
  if (days > -7 && days < 7) return date.toLocaleDateString(undefined, { weekday: "long" });
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(date.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }) });
}

export function laterWhen(one: JidaiLater): string {
  if (one.status === "paused") return t("later.paused");
  if (one.trigger.type === "event") return t("later.on_event");
  return one.nextDueAt ? whenText(one.nextDueAt) : t("later.soon");
}

/** How often, for the common cases; anything else is left to its name. */
export function laterOften(one: JidaiLater): string {
  if (one.trigger.type === "every") return t("later.every", { time: String(one.trigger.every) });
  const cron = one.trigger.type === "cron" ? one.trigger.cron?.trim().match(/^(\d{1,2}) (\d{1,2}) \* \* (\*|1-5|MON-FRI|[0-7])$/i) : null;
  if (!cron) return "";
  const time = new Date(2026, 0, 4, Number(cron[2]), Number(cron[1])).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (cron[3] === "*") return t("later.every_day", { time });
  if (cron[3].length > 1) return t("later.weekdays", { time });
  // The 4th of January 2026 was a Sunday.
  return t("later.every_weekday", { day: new Date(2026, 0, 4 + Number(cron[3]) % 7).toLocaleDateString(undefined, { weekday: "long" }), time });
}

export const repeats = (one: JidaiLater) => one.trigger.type !== "at";

/** What the agent was asked to do later. The engine keeps it and does it, as long as the app is open. */
export function useLater(client: JidaiServerClient | null | undefined, workspaceId: string | null | undefined) {
  const queries = useQueryClient();
  const queryKey = ["later", client?.baseUrl, workspaceId];
  const list = useQuery({
    queryKey,
    enabled: Boolean(client && workspaceId),
    refetchInterval: 20_000,
    refetchOnMount: "always",
    queryFn: async () => (client && workspaceId ? await client.listLater(workspaceId) : [])
      .filter((one) => one.status !== "done")
      .sort((a, b) => (a.status === "paused" ? 1 : 0) - (b.status === "paused" ? 1 : 0) || (a.nextDueAt ?? Infinity) - (b.nextDueAt ?? Infinity)),
  });
  const change = useMutation({
    mutationFn: async ({ id, what }: { id: string; what: "pause" | "resume" | "run" | "cancel" }) => {
      if (client && workspaceId) await client.changeLater(workspaceId, id, what);
    },
    onSettled: () => queries.invalidateQueries({ queryKey }),
  });
  return { list: list.data ?? [], known: list.isSuccess, failed: list.isError, change };
}
