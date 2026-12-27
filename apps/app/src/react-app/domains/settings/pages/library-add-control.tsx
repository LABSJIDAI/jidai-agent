/** @jsxImportSource react */
import { useState } from "react";
import { Loader2, Plus } from "@/brand/icons";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { t } from "../../../../i18n";
import type { LibraryAddKind } from "../library";
import { LibraryAddKindPicker } from "./library-add-kind-picker";

export function libraryAddKindLabel(kind: LibraryAddKind) {
  switch (kind) {
    case "skill":
      return t("extensions.add_skill");
    case "workspace-mcp":
      return t("extensions.add_workspace_mcp");
  }
}

const unavailableClassName = "data-disabled:cursor-not-allowed data-disabled:opacity-50 data-disabled:active:translate-y-0";

export function LibraryAddControl(props: {
  kinds: LibraryAddKind[];
  onSelect: (kind: LibraryAddKind) => void;
  pending?: boolean;
  size?: "xs" | "sm" | "default";
  variant?: "default" | "outline" | "ghost";
  iconOnly?: boolean;
  disabledReason?: string;
  label?: string;
}) {
  const kinds = props.kinds;
  const [pickerOpen, setPickerOpen] = useState(false);
  if (kinds.length === 0) return null;
  const size = props.size ?? "default";
  const variant = props.variant ?? "default";
  const pendingLabel = t("den.checking_session");

  const onlyKind = kinds[0];
  if (kinds.length === 1 && onlyKind) {
    const label = props.label ?? libraryAddKindLabel(onlyKind);
    return (
      <Tooltip>
        <TooltipTrigger render={
          <Button
            variant={variant}
            size={props.iconOnly ? "icon-sm" : size}
            className={cn(props.iconOnly ? "shrink-0 rounded-lg text-dls-secondary hover:bg-dls-hover hover:text-foreground" : "shrink-0 rounded-lg", unavailableClassName)}
            disabled={props.pending || Boolean(props.disabledReason)}
            focusableWhenDisabled
            aria-busy={props.pending}
            aria-label={label}
            onClick={() => props.onSelect(onlyKind)}
          >
            {props.pending ? <Loader2 size={16} className="animate-spin" /> : <Plus size={props.iconOnly ? 20 : 16} className={props.iconOnly ? "size-5" : undefined} />}
            {props.iconOnly ? null : label}
          </Button>
        } />
        <TooltipContent>{props.disabledReason ?? (props.pending ? pendingLabel : label)}</TooltipContent>
      </Tooltip>
    );
  }

  return (
    <>
      <Tooltip>
        <TooltipTrigger render={
          <Button
            variant={variant}
            size={props.iconOnly ? "icon-sm" : size}
            className={cn("shrink-0 gap-1 rounded-lg", unavailableClassName)}
            aria-label={props.label ?? t("common.add")}
            aria-busy={props.pending}
            disabled={props.pending || Boolean(props.disabledReason)}
            focusableWhenDisabled
            onClick={() => setPickerOpen(true)}
          >
            {props.pending ? <Loader2 size={16} className="animate-spin" /> : <Plus size={props.iconOnly ? 20 : 16} className={props.iconOnly ? "size-5" : undefined} />}
            {props.iconOnly ? null : props.label ?? t("common.add")}
          </Button>
        } />
        <TooltipContent>{props.disabledReason ?? (props.pending ? pendingLabel : props.label ?? t("common.add"))}</TooltipContent>
      </Tooltip>
      <LibraryAddKindPicker
        open={pickerOpen}
        kinds={kinds}
        onClose={() => setPickerOpen(false)}
        onSelect={props.onSelect}
      />
    </>
  );
}
