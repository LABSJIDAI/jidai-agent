/** @jsxImportSource react */
import { useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { getDisplaySessionTitle } from "@/app/lib/session-title";
import { isMacPlatform } from "@/app/utils";
import type { WorkspaceSessionGroup } from "@/app/types";
import { cn } from "@/lib/utils";
import { t } from "@/i18n";
import { isActiveWorkSessionStatus, isNeedsAttentionSessionStatus } from "@/react-app/domains/session/sidebar/utils";
import { Footprint } from "../dotted";

/** The footprint at the top left opens the list, and is where one gets everywhere from. */
export function ListButton({ needsYou }: { needsYou?: boolean }) {
  const { open, openMobile, isMobile, toggleSidebar } = useSidebar();
  const key = isMacPlatform() ? "⌘B" : "Ctrl+B";
  return (
    <Tooltip>
      <TooltipTrigger render={
        <button type="button" data-sidebar-toggle="main" data-testid="main-sidebar-toggle" onClick={toggleSidebar}
          aria-label={t("window.list")} aria-expanded={isMobile ? openMobile : open} aria-keyshortcuts={isMacPlatform() ? "Meta+B" : "Control+B"}
          className="titlebar-no-drag relative flex size-9 shrink-0 items-center justify-center rounded-[10px] text-[var(--lamp)] outline-none transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none">
          <Footprint className="h-[21px] w-[25px]" />
          {needsYou ? <span className="absolute right-0.5 top-1 size-2 rounded-full bg-[var(--hot)]" /> : null}
        </button>
      } />
      <TooltipContent>{t("window.list")} ({key})</TooltipContent>
    </Tooltip>
  );
}

/** One dot for each other conversation that is at work or waits for the person. It says its name when pointed at. */
export function OtherConversations({ groups, statuses, waiting, selectedId, onOpen }: {
  groups: WorkspaceSessionGroup[];
  statuses?: Record<string, string>;
  waiting?: Record<string, string>;
  selectedId: string | null;
  onOpen: (workspaceId: string, sessionId: string) => void;
}) {
  const all = groups.flatMap(({ workspace, sessions }) => sessions.flatMap((session) => {
    if (session.id === selectedId || session.parentID || session.time?.archived) return [];
    const needs = Boolean(waiting?.[session.id]) || isNeedsAttentionSessionStatus(statuses?.[session.id]);
    if (!needs && !isActiveWorkSessionStatus(statuses?.[session.id])) return [];
    return [{ id: session.id, workspaceId: workspace.id, title: getDisplaySessionTitle(session.title), needs }];
  })).slice(0, 9);
  if (!all.length) return null;
  return (
    <div className="titlebar-no-drag flex items-center gap-0.5" role="group" aria-label={t("window.others")}>
      {all.map((one) => (
        <Tooltip key={one.id}>
          <TooltipTrigger render={
            <button type="button" aria-label={`${one.title}: ${one.needs ? t("window.waits") : t("window.works")}`} onClick={() => onOpen(one.workspaceId, one.id)}
              className="flex size-6 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className={cn("size-2 rounded-full transition-transform hover:scale-150", one.needs ? "bg-[var(--hot)]" : "bg-[var(--lamp)] motion-safe:animate-[jidai-breathe_1.8s_ease-in-out_infinite]")} />
            </button>
          } />
          <TooltipContent>{one.title}, {one.needs ? t("window.waits") : t("window.works")}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  );
}
