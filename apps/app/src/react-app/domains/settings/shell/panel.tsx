/** @jsxImportSource react */
import type * as React from "react";
import { cn } from "@/lib/utils";

type SettingsContentProps = {
  children: React.ReactNode;
};

export function SettingsContent(props: SettingsContentProps) {
  return <div className="flex min-w-0 flex-col gap-8">{props.children}</div>;
}

type SettingsPanelProps = {
  children: React.ReactNode;
};

export function SettingsPanel(props: SettingsPanelProps) {
  return (
    <div className="flex w-full flex-wrap items-end justify-between gap-x-6 gap-y-4">
      {props.children}
    </div>
  );
}

type SettingsPanelHeadingProps = {
  children: React.ReactNode;
  className?: string;
};

export function SettingsPanelHeading(props: SettingsPanelHeadingProps) {
  return <div className={cn("flex flex-col gap-y-1", props.className)}>{props.children}</div>;
}

type SettingsPanelTitleProps = {
  children: React.ReactNode;
  className?: string;
};

export function SettingsPanelTitle(props: SettingsPanelTitleProps) {
  return <h1 className={cn("text-[27px] font-semibold leading-[34px] tracking-[-0.018em]", props.className)}>{props.children}</h1>;
}

type SettingsPanelDescriptionProps = {
  children: React.ReactNode;
};

export function SettingsPanelDescription(props: SettingsPanelDescriptionProps) {
  return <p className="max-w-[58ch] text-[15px] leading-[23px] text-muted-foreground">{props.children}</p>;
}
