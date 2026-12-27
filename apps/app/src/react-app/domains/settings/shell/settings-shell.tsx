/** @jsxImportSource react */
import type * as React from "react";
import { useRef } from "react";
import { DesktopUpdateButton } from "../state/desktop-updater-provider";
import { ArrowLeft, ChevronDown, Folder, X } from "@/brand/icons";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { t } from "../../../../i18n";
import { GeckoField } from "@/brand/gecko-field";
import { SettingsFindBar, SettingsFindButton, useSettingsFind } from "../find/settings-find";
import {
  SettingsPage,
  SettingsBetaBadge,
  SettingsIndex,
  SETTINGS_GROUPS,
  getSettingsTabIcon,
  getSettingsTabLabel,
  isSettingsTabBeta,
  useSettingsNavGroups,
} from "./settings-page";

type SettingsPageFrameProps = Omit<React.ComponentProps<typeof SettingsPage>, "children">;

export type SettingsShellProps = SettingsPageFrameProps & {
  selectedWorkspaceId: string;
  selectedWorkspaceName: string;
  selectedWorkspaceColor: string;
  workspaces: Array<{ id: string; name: string; color: string }>;
  headerStatus?: string;
  busyHint?: string | null;
  onSelectWorkspace: (workspaceId: string) => void;
  onClose: () => void;
  headerLeadingSlot?: React.ReactNode;
  children: React.ReactNode;
  modalSlot?: React.ReactNode;
  footer?: React.ReactNode;
  compact?: boolean;
};

export function SettingsShell(props: SettingsShellProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const find = useSettingsFind({
    scopeRef: shellRef,
    besideChat: props.compact === true,
  });
  const page = (
    <div className="relative">
      <div ref={pageRef}>
        <SettingsPage {...props}>{props.children}</SettingsPage>
      </div>
      {find.open ? <SettingsFindBar contentRef={pageRef} focusNonce={find.focusNonce} onClose={find.closeFind} /> : null}
    </div>
  );

  const menu = <SettingsSectionMenu activeTab={props.activeTab} developerMode={props.developerMode} onSelectTab={props.onSelectTab} />;
  // Which folder a page is for is only a question once there is more than one.
  const folder = props.workspaces.length > 1 ? (
    <WorkspaceMenu selectedWorkspaceId={props.selectedWorkspaceId} selectedWorkspaceName={props.selectedWorkspaceName} workspaces={props.workspaces} onSelectWorkspace={props.onSelectWorkspace} />
  ) : null;

  if (props.compact) {
    return (
      <div ref={shellRef} data-settings className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-[var(--raised)]">
        <header className="flex h-[52px] shrink-0 items-center justify-between gap-2 px-3 mac:titlebar-drag">
          <div className="flex min-w-0 items-center gap-1 mac:titlebar-no-drag">{menu}{folder}</div>
          <div className="flex shrink-0 items-center gap-1 mac:titlebar-no-drag">
            <SettingsFindButton onOpen={find.openFind} />
            <Button variant="ghost" size="icon-sm" type="button" onClick={props.onClose} title={t("dashboard.close_settings")} aria-label={t("dashboard.close_settings")}><X /></Button>
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto px-5 pb-10 pt-2">{page}{props.modalSlot}{props.footer}</main>
      </div>
    );
  }

  return (
    <div ref={shellRef} data-settings className="relative flex h-dvh min-h-dvh w-full flex-col overflow-hidden bg-background text-foreground">
      <GeckoField />
      <header data-settings-titlebar className="relative z-20 flex h-[52px] shrink-0 items-center justify-between gap-3 pr-3 pl-3 electron:titlebar-drag mac:pl-[max(12px,var(--window-controls-left))]">
        <div className="titlebar-no-drag flex min-w-0 items-center gap-1.5">
          <Button variant="ghost" size="sm" type="button" data-testid="settings-back" className="gap-2 px-2 text-[14px] text-muted-foreground" onClick={props.onClose}>
            <ArrowLeft className="size-4" />{t("settings.back")}
          </Button>
          <div className="lg:hidden">{menu}</div>
          {folder}
          {props.busyHint ? <span role="status" className="hidden truncate pl-1 text-[13px] text-muted-foreground lg:inline">{props.busyHint}</span> : null}
        </div>
        <div className="titlebar-no-drag flex shrink-0 items-center gap-1">
          <SettingsFindButton onOpen={find.openFind} />
          <DesktopUpdateButton />
        </div>
      </header>
      <main className="relative z-10 min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[930px] justify-center gap-14 px-5 pb-20 pt-8 lg:pt-14">
          <div className="sticky top-14 hidden w-[196px] shrink-0 self-start lg:block" data-keep-off>
            <SettingsIndex activeTab={props.activeTab} onSelectTab={props.onSelectTab} developerMode={props.developerMode} />
          </div>
          <div className="min-w-0 max-w-[640px] flex-1" data-keep-off>{page}</div>
        </div>
        {props.modalSlot}
        {props.footer}
      </main>
    </div>
  );
}

function SettingsSectionMenu(props: Pick<SettingsPageFrameProps, "activeTab" | "developerMode" | "onSelectTab">) {
  const groups = useSettingsNavGroups(props.developerMode);
  const sections = SETTINGS_GROUPS.map((group) => ({ label: t(`settings.group_${group}`), tabs: groups[group] })).filter((section) => section.tabs.length > 0);
  const ActiveIcon = getSettingsTabIcon(props.activeTab);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={(
          <Button variant="ghost" size="sm" className="min-w-0 max-w-60 justify-start gap-2 px-2 text-[14px]">
            <ActiveIcon className="size-4 shrink-0" />
            <span className="truncate">{getSettingsTabLabel(props.activeTab)}</span>
            {isSettingsTabBeta(props.activeTab) ? <SettingsBetaBadge /> : null}
            <ChevronDown className="ml-auto size-4 shrink-0" />
          </Button>
        )}
      />
      <DropdownMenuContent className="w-64">
        {sections.map((section, index) => (
          <DropdownMenuGroup key={section.label}>
            {index > 0 ? <DropdownMenuSeparator /> : null}
            <DropdownMenuLabel>{section.label}</DropdownMenuLabel>
            {section.tabs.map((tab) => {
              const Icon = getSettingsTabIcon(tab);
              return (
                <DropdownMenuItem
                  key={tab}
                  onClick={() => props.onSelectTab(tab)}
                  className={props.activeTab === tab ? "bg-foreground/10 text-accent-foreground" : undefined}
                >
                  <Icon />
                  <span>{getSettingsTabLabel(tab)}</span>
                  {isSettingsTabBeta(tab) ? <SettingsBetaBadge className="ml-auto" /> : null}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function WorkspaceMenu(props: Pick<SettingsShellProps, "selectedWorkspaceId" | "selectedWorkspaceName" | "workspaces" | "onSelectWorkspace">) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={(
          <Button variant="ghost" size="sm" className="min-w-0 max-w-52 justify-start gap-2 px-2 text-[14px] text-muted-foreground">
            <Folder className="size-4 shrink-0" />
            <span className="truncate">{props.selectedWorkspaceName}</span>
            <ChevronDown className="ml-auto size-4 shrink-0" />
          </Button>
        )}
      />
      <DropdownMenuContent className="w-56">
        {props.workspaces.map((workspace) => (
          <DropdownMenuItem
            key={workspace.id}
            onClick={() => props.onSelectWorkspace(workspace.id)}
            disabled={workspace.id === props.selectedWorkspaceId}
          >
            <span className="truncate">{workspace.name}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
