/** @jsxImportSource react */
import { useEffect, useMemo, useState } from "react";
import { Bell } from "@/brand/icons";
import { useLocation } from "react-router";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { t } from "@/i18n";
import { ActivityEmpty } from "@/react-app/domains/activity/activity-empty";
import { useNotificationStore } from "@/react-app/kernel/notification-store";
import { useControlAction, type JidaiControlAction } from "./control/control-provider";
import { openNotificationCenterEvent } from "./notifications";
import { useShellConfig } from "./shell-config";

export function NotificationBell({ align = "end" }: { align?: "start" | "end" }) {
  const { config } = useShellConfig();
  const [open, setOpen] = useState(false);
  const notifications = useNotificationStore((state) => state.notifications);
  const onActivityPage = useLocation().pathname === "/activity";

  const notificationsListAction = useMemo<JidaiControlAction>(() => ({
    id: "notifications.list",
    label: "List notifications",
    description: "Return the current background notification entries.",
    kind: "query",
    effects: { data: "read", ui: "none", external: false },
    sideEffect: "none",
    execute: () => notifications.map((notification) => ({
      id: notification.id,
      kind: notification.kind,
      severity: notification.severity,
      title: notification.title,
      body: notification.body,
      count: notification.count,
      readAt: notification.readAt,
      actionType: notification.action?.type ?? null,
      actionLabel: notification.actionLabel ?? null,
    })),
  }), [notifications]);
  useControlAction(notificationsListAction);

  useEffect(() => {
    if (!config.notifications) return;
    const handler = () => setOpen(true);
    window.addEventListener(openNotificationCenterEvent, handler);
    return () => window.removeEventListener(openNotificationCenterEvent, handler);
  }, [config.notifications]);

  if (!config.notifications || !open) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={
        <Button
          variant="ghost"
          size="icon-sm"
          data-notification-bell
          className={cn("relative rounded-lg titlebar-no-drag", onActivityPage && "bg-muted")}
          title={t("activity.title")}
          aria-label={t("activity.title")}
          aria-current={onActivityPage ? "page" : undefined}
        >
          <Bell strokeWidth={1.5} />
        </Button>
      } />
      <PopoverContent align={align} side="bottom" sideOffset={4} data-notification-panel className="w-95 max-w-[calc(100vw-1rem)] gap-0 overflow-hidden rounded-xl p-0 data-open:animate-none motion-reduce:animate-none!">
        <div className="flex h-10 items-center justify-between gap-3 px-3.5">
          <PopoverTitle className="text-sm font-semibold">{t("activity.title")}</PopoverTitle>
        </div>
        <ActivityEmpty compact />
      </PopoverContent>
    </Popover>
  );
}
