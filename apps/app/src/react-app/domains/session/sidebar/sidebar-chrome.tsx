/** @jsxImportSource react */
import { Search } from "@/brand/icons";
import { Button } from "@/components/ui/button";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { isMacPlatform } from "@/app/utils";
import { t } from "@/i18n";
import { NotificationBell } from "../../../shell/notification-center";
import { useShellConfig } from "../../../shell/shell-config";

export function SidebarToggle({ surface }: { surface: "sidebar" | "main" }) {
  const { open, openMobile, isMobile } = useSidebar();
  return (
    <SidebarTrigger
      data-sidebar-toggle={surface}
      data-testid={`${surface}-sidebar-toggle`}
      className="size-8! rounded-lg text-muted-foreground transition-colors hover:bg-muted titlebar-no-drag"
      aria-expanded={isMobile ? openMobile : open}
      aria-keyshortcuts={isMacPlatform() ? "Meta+B" : "Control+B"}
      title={`Toggle sidebar (${isMacPlatform() ? "⌘B" : "Ctrl+B"})`}
      onClick={() => {
        if (isMobile) return;
        requestAnimationFrame(() => {
          document.querySelector<HTMLButtonElement>(`[data-sidebar-toggle="${open ? "main" : "sidebar"}"]`)?.focus({ preventScroll: true });
        });
      }}
    />
  );
}

export function SidebarActions({ onOpenSessionSearch }: { onOpenSessionSearch?: () => void }) {
  return (
    <div data-sidebar-actions className="flex shrink-0 items-center gap-0.5 titlebar-no-drag">
      {onOpenSessionSearch ? (
        <Tooltip>
          <TooltipTrigger render={
            <Button variant="ghost" size="icon-sm" className="rounded-lg text-muted-foreground transition-colors hover:bg-muted"
              aria-label={t("workspace_list.search_sessions")}
              aria-keyshortcuts={isMacPlatform() ? "Meta+Shift+F" : "Control+Shift+F"}
              onClick={onOpenSessionSearch}>
              <Search strokeWidth={1.5} />
            </Button>
          } />
          <TooltipContent>{t("workspace_list.search_sessions")} ({isMacPlatform() ? "⌘⇧F" : "Ctrl+Shift+F"})</TooltipContent>
        </Tooltip>
      ) : null}
      <NotificationBell align="start" />
    </div>
  );
}

export function MainSidebarControls({ onOpenSessionSearch }: { onOpenSessionSearch?: () => void }) {
  const { open, isMobile, openMobile } = useSidebar();
  const { config } = useShellConfig();
  if (open && !isMobile) return null;
  return (
    <div className="flex shrink-0 items-center gap-1 titlebar-no-drag">
      <SidebarToggle surface="main" />
      {isMobile && openMobile ? (
        <div aria-hidden="true" className="flex gap-0.5">
          {onOpenSessionSearch ? <span className="size-8" /> : null}
          {config.notifications ? <span className="size-8" /> : null}
        </div>
      ) : <SidebarActions onOpenSessionSearch={onOpenSessionSearch} />}
    </div>
  );
}
