"use client";

import * as React from "react";
import { ChevronDown } from "@/brand/icons";
import { useIsMobile } from "@/hooks/use-mobile";
import type { ModelOption, ModelRef } from "@/app/types";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ModelPickerPanel } from "@/react-app/domains/models/model-picker-panel";
import { useModelCatalog, useModelChoice } from "@/react-app/domains/models/use-model-catalog";
import { useWorkspace } from "@/react-app/shell/workspace-provider";
import { useSetWorkspaceDefaultModel } from "@/react-app/kernel/use-workspace-model-default";
import { openProviderAuthEvent } from "@/react-app/shell/new-providers-listener";
import { openComposerModelPickerEvent, openProviderSettings } from "@/react-app/domains/models/open-model-picker";
import { modelTitle, modelTriggerSettings } from "@/react-app/domains/models/model-catalog";
import { useModelPickerCatalogStore } from "@/react-app/domains/session/models/model-collections-store";

export { ModelPickerFooter } from "@/react-app/domains/models/model-picker-panel";

interface ModelSelectProps {
  open: boolean;
  value: ModelRef;
  onOpenChange: (open: boolean) => void;
  onChange: (model: ModelRef, variant?: string | null) => void;
  disabled?: boolean;
  sessionId?: string;
  fallbackOptions?: readonly ModelOption[];
  behaviorValue?: string | null;
  behaviorOptions?: { value: string | null; label: string }[];
  onBehaviorChange?: (value: string | null) => void;
}

function ModelSelectTrigger({ label, fast, disabled }: { label: string; fast?: boolean; disabled?: boolean }) {
  return (
    <PopoverTrigger type="button" disabled={disabled} aria-label="Change model" title={fast ? `${label} · Fast` : label}
      className="inline-flex h-9 min-w-0 items-center gap-1 px-1.5 text-sm text-muted-foreground hover:text-foreground focus-visible:rounded focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
      <span className="max-w-56 truncate">
        {label}{fast ? <span data-testid="model-fast-indicator" className="text-xs font-medium"> · Fast</span> : null}
      </span>
      <ChevronDown className="size-3 shrink-0" />
    </PopoverTrigger>
  );
}

export function ModelSelect({ open, value, onOpenChange, onChange, disabled = false, sessionId,
  fallbackOptions = [], behaviorValue = null, behaviorOptions = [], onBehaviorChange }: ModelSelectProps) {
  const [focusAlternative, setFocusAlternative] = React.useState(false);
  const isMobile = useIsMobile();
  const popupRef = React.useRef<HTMLDivElement>(null);
  const searchInputRef = React.useRef<HTMLInputElement>(null);
  const workspace = useWorkspace();
  const setWorkspaceDefault = useSetWorkspaceDefaultModel();
  const choice = useModelChoice();
  const catalog = useModelCatalog({ client: workspace.client, baseUrl: workspace.engineUrl, directory: workspace.selectedWorkspaceRoot,
    enabled: true, refreshWhen: open, fallbackOptions, disabledProviders: choice.disabledProviders,
    current: value });
  const { options, catalogState, retainedSelection } = catalog;
  React.useEffect(() => {
    const recover = (event: Event) => {
      if (!(event instanceof CustomEvent) || (event.detail?.sessionId || undefined) !== (sessionId || undefined)) return;
      setFocusAlternative(event.detail?.focusAlternative !== false); onOpenChange(true);
    };
    window.addEventListener(openComposerModelPickerEvent, recover);
    return () => window.removeEventListener(openComposerModelPickerEvent, recover);
  }, [sessionId, onOpenChange]);
  const catalogOwner = React.useRef(Symbol());
  React.useLayoutEffect(() => {
    if (sessionId) useModelPickerCatalogStore.getState().publish(sessionId, catalogOwner.current, catalog.actionOptions);
  }, [sessionId, catalog.actionOptions]);
  React.useEffect(() => {
    const owner = catalogOwner.current;
    return () => { if (sessionId) useModelPickerCatalogStore.getState().release(sessionId, owner); };
  }, [sessionId]);
  const selected = options.find((option) => option.providerID === value.providerID && option.modelID === value.modelID);
  const name = catalog.currentOption ? modelTitle(catalog.currentOption) : undefined;
  const { summary, fast: fastOn } = modelTriggerSettings({ model: value, named: name !== undefined,
    verified: catalogState.state === "ready",
    options: selected?.behaviorOptions ?? catalog.currentOption?.behaviorOptions ?? behaviorOptions, value: behaviorValue });
  const label = `${name ?? "Select model"}${summary ? ` · ${summary}` : ""}`;
  const select = (option: ModelOption, behavior?: { variant: string | null }) => choice.choose(option, () => {
    onChange({ providerID: option.providerID, modelID: option.modelID }, behavior?.variant);
    if (behavior) onBehaviorChange?.(behavior.variant);
    onOpenChange(false);
  });
  const openProvider = () => {
    onOpenChange(false);
    window.dispatchEvent(new CustomEvent(openProviderAuthEvent, { detail: { sessionId } }));
  };
  const openSettings = () => { onOpenChange(false); openProviderSettings(); };
  return <Popover open={open} onOpenChange={(next) => {
    setFocusAlternative(false); onOpenChange(next);
  }}>
    <ModelSelectTrigger label={label} fast={fastOn} disabled={disabled} />
    <PopoverContent ref={popupRef} tabIndex={-1} align="start" initialFocus={() => isMobile || focusAlternative ? popupRef.current : searchInputRef.current} data-testid="composer-model-picker" className="flex max-h-[min(var(--available-height),36rem)] w-90 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl p-0">
      <ModelPickerPanel searchInputRef={searchInputRef} options={options} current={value} behaviorValue={behaviorValue} fallbackBehaviorOptions={behaviorOptions}
        onSelect={select} onBehaviorChange={onBehaviorChange} focusAlternative={focusAlternative} catalogState={catalogState} retainedSelection={retainedSelection}
        onConnectProvider={openProvider} onOpenProviderSettings={openSettings}
        onSetWorkspaceDefault={setWorkspaceDefault} />
    </PopoverContent>
  </Popover>;
}
