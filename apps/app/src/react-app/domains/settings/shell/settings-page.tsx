/** @jsxImportSource react */
import type * as React from "react";
import {
  Bug,
  Clock,
  Cog,
  FolderLock,
  HardDriveDownload,
  Keyboard,
  Monitor,
  Paintbrush,
  Puzzle,
  RefreshCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Wrench,
  Zap,
} from "@/brand/icons";

import { t } from "../../../../i18n";
import type { PlatformCapabilities } from "../../../../app/lib/platform-capabilities";
import type { SettingsTab } from "../../../../app/types";
import { isElectronRuntime } from "../../../../app/utils";
import { cn } from "@/lib/utils";
import { usePlatform } from "../../../kernel/platform";
import {
  SettingsContent,
  SettingsPanel,
  SettingsPanelDescription,
  SettingsPanelHeading,
  SettingsPanelTitle,
} from "./panel";

export function getSettingsTabIcon(tab: SettingsTab) {
  switch (tab) {
    case "ai":
      return Zap;
    case "preferences":
      return SlidersHorizontal;
    case "permissions":
      return FolderLock;
    case "skills":
      return Sparkles;
    case "extensions":
      return Puzzle;
    case "environment":
      return Terminal;
    case "advanced":
      return Wrench;
    case "import":
      return HardDriveDownload;
    case "appearance":
      return Paintbrush;
    case "shortcuts":
      return Keyboard;
    case "computer":
      return Monitor;
    case "later":
      return Clock;
    case "updates":
      return RefreshCcw;
    case "recovery":
      return ShieldCheck;
    case "debug":
      return Bug;
    default:
      return Cog;
  }
}

export function getSettingsTabLabel(tab: SettingsTab) {
  switch (tab) {
    case "ai":
      return t("settings.name_ai");
    case "ollama":
      return t("settings.name_ollama");
    case "preferences":
      return t("settings.name_preferences");
    case "permissions":
      return t("settings.name_permissions");
    case "skills":
      return t("settings.tab_skills");
    case "extensions":
      return t("settings.tab_extensions");
    case "environment":
      return t("settings.name_environment");
    case "advanced":
      return t("settings.name_advanced");
    case "import":
      return t("settings.name_import");
    case "appearance":
      return t("settings.name_appearance");
    case "shortcuts":
      return t("settings.name_shortcuts");
    case "computer":
      return t("settings.name_computer");
    case "updates":
      return t("settings.tab_updates");
    case "recovery":
      return t("settings.tab_recovery");
    case "debug":
      return t("settings.tab_debug");
    case "later":
      return t("settings.name_later");
    case "general":
      return t("settings.name_general");
    default:
      return t("settings.tab_general");
  }
}

export function getSettingsTabDescription(tab: SettingsTab) {
  switch (tab) {
    case "ai":
      return t("settings.about_ai");
    case "ollama":
      return t("settings.about_ollama");
    case "preferences":
      return t("settings.about_preferences");
    case "permissions":
      return t("settings.about_permissions");
    case "skills":
      return t("settings.tab_description_skills");
    case "extensions":
      return t("settings.tab_description_extensions");
    case "environment":
      return t("settings.about_environment");
    case "advanced":
      return t("settings.about_advanced");
    case "import":
      return t("settings.about_import");
    case "appearance":
      return t("settings.about_appearance");
    case "shortcuts":
      return t("settings.about_shortcuts");
    case "computer":
      return t("settings.about_computer");
    case "updates":
      return t("settings.tab_description_updates");
    case "recovery":
      return t("settings.tab_description_recovery");
    case "debug":
      return t("settings.tab_description_debug");
    case "later":
      return t("settings.about_later");
    case "general":
      return t("settings.about_general");
    default:
      return t("settings.tab_description_general");
  }
}

/** Three short lists: what is about the person, what is about the agent, and what is under the hood. */
export type SettingsNavGroups = { you: SettingsTab[]; agent: SettingsTab[]; under: SettingsTab[] };

export function settingsTabs(developerMode: boolean, capabilities: Pick<PlatformCapabilities, "autoUpdate">, options: { desktop?: boolean } = {}): SettingsNavGroups {
  return {
    you: ["general", "appearance", "shortcuts"],
    agent: ["ai", "ollama", "preferences", "permissions", "later", ...(options.desktop ? ["computer" as const] : [])],
    under: ["import", "environment", ...(capabilities.autoUpdate ? ["updates" as const] : []), "advanced", ...(developerMode ? ["debug" as const] : [])],
  };
}

export function isSettingsTabBeta(_tab: SettingsTab) {
  return false;
}

export function isSettingsTabActive(activeTab: SettingsTab, tab: SettingsTab) {
  return activeTab === tab;
}

export function SettingsBetaBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-full border border-amber-6/40 bg-amber-3/60 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-11",
        className,
      )}
    >
      {t("common.beta")}
    </span>
  );
}

function SettingsSidebarTabLabel({ tab }: { tab: SettingsTab }) {
  return (
    <>
      <span>{getSettingsTabLabel(tab)}</span>
      {isSettingsTabBeta(tab) ? <SettingsBetaBadge className="ml-auto" /> : null}
    </>
  );
}

export function getSettingsNavGroups(input: {
  developerMode: boolean;
  capabilities: Pick<PlatformCapabilities, "autoUpdate">;
}): SettingsNavGroups {
  return settingsTabs(input.developerMode, input.capabilities, { desktop: isElectronRuntime() });
}

export function useSettingsNavGroups(developerMode: boolean): SettingsNavGroups {
  const platform = usePlatform();
  return getSettingsNavGroups({ developerMode, capabilities: platform.capabilities });
}

export const SETTINGS_GROUPS = ["you", "agent", "under"] as const;

type SettingsPageProps = {
  activeTab: SettingsTab;
  onSelectTab: (tab: SettingsTab) => void;
  developerMode: boolean;
  children: React.ReactNode;
};

/** The pages by name, at the side of the page itself. The one that is open has the lamp's dot. */
export function SettingsIndex(props: Pick<SettingsPageProps, "activeTab" | "onSelectTab" | "developerMode">) {
  const groups = useSettingsNavGroups(props.developerMode);
  return (
    <nav aria-label={t("settings.pages")} className="flex flex-col gap-6">
      {SETTINGS_GROUPS.map((group) => (
        <div key={group} className="flex flex-col">
          <div className="pb-1 pl-4 text-[12.5px] text-muted-foreground">{t(`settings.group_${group}`)}</div>
          {groups[group].map((tab) => (
            <button key={tab} type="button" data-settings-tab={tab} aria-current={props.activeTab === tab ? "page" : undefined} onClick={() => props.onSelectTab(tab)}
              className="group flex h-[33px] items-center gap-2.5 rounded-[10px] text-left text-[14.5px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:font-semibold aria-[current=page]:text-foreground">
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-[var(--lamp)] opacity-0 group-aria-[current=page]:opacity-100" />
              {getSettingsTabLabel(tab)}
            </button>
          ))}
        </div>
      ))}
    </nav>
  );
}

export function SettingsPageHeading({ activeTab }: Pick<SettingsPageProps, "activeTab">) {
  return (
    <SettingsPanelHeading>
      <SettingsPanelTitle>{getSettingsTabLabel(activeTab)}</SettingsPanelTitle>
      <SettingsPanelDescription>{getSettingsTabDescription(activeTab)}</SettingsPanelDescription>
    </SettingsPanelHeading>
  );
}

export function SettingsPage(props: SettingsPageProps) {
  return (
    <SettingsContent>
      {props.activeTab !== "extensions" && props.activeTab !== "ai" ? <SettingsPanel>
        <SettingsPageHeading activeTab={props.activeTab} />
      </SettingsPanel> : null}

      {props.children}
    </SettingsContent>
  );
}
