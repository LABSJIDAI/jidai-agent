/** @jsxImportSource react */
import type { JidaiServerClient } from "@/app/lib/jidai-server";
import { Clock, Repeat2 } from "@/brand/icons";
import { LaterMenu } from "@/brand/home/home";
import { laterOften, laterWhen, repeats, useLater } from "@/brand/home/later";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";

/** Everything the agent was asked to do later, to be looked at and stopped in one place. */
export function LaterView({ client, workspaceId }: { client: JidaiServerClient | null; workspaceId: string | null }) {
  const later = useLater(client, workspaceId);
  if (later.failed) return <p role="alert" className="text-[15px] leading-6 text-destructive">{t("later.unreadable")}</p>;
  if (!later.known) return null;
  if (!later.list.length) return (
    <div className="max-w-[56ch] text-[15px] leading-6 text-muted-foreground">
      <p>{t("later.none")}</p>
      <p className="mt-3 text-foreground">{t("later.example")}</p>
    </div>
  );
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col">
        {later.list.map((one) => {
          const Icon = repeats(one) ? Repeat2 : Clock;
          return (
            <li key={one.id} className={cn("-mx-3 flex items-start gap-3.5 rounded-[13px] px-3 py-3", one.status === "paused" && "text-muted-foreground")}>
              <Icon className="mt-1 size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <div className="text-[16px] font-medium leading-6 wrap-anywhere">{one.name}</div>
                <div className="text-[14px] leading-[21px] text-muted-foreground">{laterOften(one) ? one.status === "paused" ? `${laterOften(one)}, ${laterWhen(one)}` : t("later.next", { often: laterOften(one), when: laterWhen(one) }) : laterWhen(one)}</div>
                {one.lastOutcome === "failed" ? <div className="text-[14px] leading-[21px] text-[var(--hot)]">{t("later.failed_last")}</div> : null}
              </div>
              <LaterMenu one={one} change={later.change} />
            </li>
          );
        })}
      </ul>
      {later.change.isError ? <p role="alert" className="text-[14px] text-destructive">{t("later.not_changed")}</p> : null}
    </div>
  );
}
