/** @jsxImportSource react */
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";
import { t } from "@/i18n";
import type { AppearanceViewProps } from "../pages/appearance-view";
import {
  LayoutSectionItem,
  LayoutSectionItemDescription,
  LayoutSectionItemHeader,
  LayoutSectionItemTitle,
} from "../settings-layout";

type ThemeMode = AppearanceViewProps["themeMode"];

interface ThemeSectionProps
  extends Pick<AppearanceViewProps, "busy" | "themeMode" | "setThemeMode"> {}

export function ThemeSection(props: ThemeSectionProps) {
  return (
    <LayoutSectionItem>
      <LayoutSectionItemHeader className="w-full">
        <LayoutSectionItemTitle>{t("settings.theme_title")}</LayoutSectionItemTitle>
        <LayoutSectionItemDescription>{t("settings.appearance_hint")}</LayoutSectionItemDescription>
      </LayoutSectionItemHeader>

      <ThemePicker
        className="pt-1"
        busy={props.busy}
        themeMode={props.themeMode}
        setThemeMode={props.setThemeMode}
      />

    </LayoutSectionItem>
  );
}

interface ThemePickerProps {
  className?: string;
  busy: boolean;
  themeMode: ThemeMode;
  setThemeMode: (value: ThemeMode) => void;
}

function ThemePicker(props: ThemePickerProps) {
  return (
    <ToggleGroup
      value={[props.themeMode]}
      onValueChange={(value) => {
        if (value[0] === null) {
          return;
        }

        props.setThemeMode(value[0] as ThemeMode);
      }}
      disabled={props.busy}
      className={cn("w-full gap-5", props.className)}
    >
      <ThemePickerItem
        value="system"
        label={t("settings.theme_system")}
      >
        <ThemePreview value="system" />
        <ThemePickerLabel>{t("settings.theme_system")}</ThemePickerLabel>
      </ThemePickerItem>
      <ThemePickerItem
        value="light"
        label={t("settings.theme_light")}
      >
        <ThemePreview value="light" />
        <ThemePickerLabel>{t("settings.theme_light")}</ThemePickerLabel>
      </ThemePickerItem>
      <ThemePickerItem
        value="dark"
        label={t("settings.theme_dark")}
      >
        <ThemePreview value="dark" />
        <ThemePickerLabel>{t("settings.theme_dark")}</ThemePickerLabel>
      </ThemePickerItem>
    </ToggleGroup>
  );
}

interface ThemePickerItemProps {
  value: ThemeMode;
  label: string;
  children: ReactNode;
}

function ThemePickerItem(props: ThemePickerItemProps) {
  return (
    <ToggleGroupItem
      value={props.value}
      aria-label={props.label}
      className="group/theme h-auto flex-1 flex-col gap-3 rounded-sm p-0 hover:bg-transparent aria-pressed:bg-transparent"
    >
      {props.children}
    </ToggleGroupItem>
  );
}

/** A window as it would look: what was, the band that is now with the place to write, and what comes. */
function Pane({ night }: { night: boolean }) {
  const line = () => <div className="relative flex h-[27%] flex-col justify-center gap-1.5 px-[18%]"><span className="h-1 w-3/5 rounded-full bg-current opacity-80" /><span className="h-1 w-2/5 rounded-full bg-current opacity-30" /></div>;
  return (
    <div className={cn("relative h-full w-full overflow-hidden", night ? "bg-[#0c1130] text-[#eef1ff]" : "bg-[#f4f6fb] text-[#101735]")}>
      <div className="absolute inset-0 opacity-20" style={{ backgroundImage: "radial-gradient(currentColor .8px, transparent 1px)", backgroundSize: "9px 9px" }} />
      {line()}
      <div className={cn("relative flex h-[46%] flex-col justify-center gap-2 px-[18%]", night ? "bg-[#2f50c4]" : "bg-[#2747b8]")}>
        <span className="h-1.5 w-1/2 rounded-full bg-white" />
        <span className={cn("h-[34%] rounded-[5px]", night ? "bg-[#0c1130]" : "bg-white")} />
        <span className="absolute right-[5%] top-1/3 size-6 rounded-full" style={{ background: "radial-gradient(#ffc23cbb, transparent 68%)" }} />
      </div>
      {line()}
    </div>
  );
}

function ThemePreview({ value }: { value: ThemeMode }) {
  return (
    <div className="aspect-4/3 w-full overflow-hidden rounded-[13px] border border-border outline-2 outline-offset-2 outline-transparent transition-[outline-color] group-data-pressed/theme:outline-[var(--lamp)] group-hover/theme:outline-foreground/20 group-data-pressed/theme:group-hover/theme:outline-[var(--lamp)]">
      {value === "system" ? <div className="grid h-full grid-cols-2"><div className="overflow-hidden"><div className="h-full w-[200%]"><Pane night={false} /></div></div><div className="overflow-hidden"><div className="-ml-[100%] h-full w-[200%]"><Pane night /></div></div></div> : <Pane night={value === "dark"} />}
    </div>
  );
}

interface ThemePickerLabelProps {
  children: string;
}

function ThemePickerLabel(props: ThemePickerLabelProps) {
  return (
    <span className="text-sm text-muted-foreground group-data-pressed/theme:text-foreground">
      {props.children}
    </span>
  );
}
