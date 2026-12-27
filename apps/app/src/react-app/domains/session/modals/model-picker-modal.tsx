import { useEffect, useRef } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useIsMobile } from "@/hooks/use-mobile";
import { useSetWorkspaceDefaultModel } from "@/react-app/kernel/use-workspace-model-default";
import { ModelPickerPanel } from "@/react-app/domains/models/model-picker-panel";
import { buildModelCatalog, resolveRetainedSelection, withoutBlockedSelection } from "@/react-app/domains/models/catalog";
import { useModelChoice } from "@/react-app/domains/models/use-model-catalog";
import type { ModelOption, ModelRef } from "@/app/types";
import { type ModelPickerCatalogState, type RetainedModelSelection } from "@/react-app/domains/models/model-catalog";

export const MODEL_PICKER_DEFAULT_SUBTITLE = "Select a model for this conversation.";
export const MODEL_PICKER_UNAVAILABLE_SUBTITLE = "The model you were using is no longer available, please select a different model for this conversation.";
export function resolveModelPickerSubtitle(subtitle: string | undefined) { return subtitle ?? MODEL_PICKER_DEFAULT_SUBTITLE; }

export type ModelPickerModalProps = {
  open: boolean;
  options: readonly ModelOption[];
  knownOptions?: readonly ModelOption[];
  disabledProviders?: string[];
  query: string;
  setQuery: (value: string) => void;
  subtitle?: string;
  current: ModelRef;
  currentBehaviorValue?: string | null;
  onSelect: (model: ModelRef) => void;
  onBehaviorChange: (model: ModelRef, value: string | null) => void;
  onToggleProvider?: (providerId: string, enabled: boolean) => void;
  onOpenSettings: () => void;
  onClose: (options?: { restorePromptFocus?: boolean }) => void;
  catalogState?: ModelPickerCatalogState;
  retainedSelection?: RetainedModelSelection;
  onSetWorkspaceDefault?: (model: ModelRef, variant?: string | null) => void | boolean | Promise<void | boolean>;
  onOpenProviderSettings: () => void;
};

export function ModelPickerModal(props: ModelPickerModalProps) {
  const isMobile = useIsMobile();
  const setWorkspaceDefault = useSetWorkspaceDefaultModel();
  const popupRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const choice = useModelChoice();
  const catalogState = props.catalogState ?? { state: "ready" } satisfies ModelPickerCatalogState;
  const catalog = buildModelCatalog({ runtime: [...(props.knownOptions ?? props.options)],
    disabledProviders: props.disabledProviders });
  const retained = resolveRetainedSelection({ current: props.current, catalog, catalogState: catalogState.state });
  const options = withoutBlockedSelection(catalog, retained);
  const selected = options.find((option) => option.providerID === props.current.providerID && option.modelID === props.current.modelID && !option.disabled);
  const behaviorValue = props.currentBehaviorValue !== undefined ? props.currentBehaviorValue : selected?.behaviorValue ?? null;
  useEffect(() => { if (props.open) props.setQuery(""); }, [props.open]);
  const openSettings = () => { props.onClose({ restorePromptFocus: false }); props.onOpenProviderSettings(); };
  return <Dialog open={props.open} onOpenChange={(open) => { if (!open) props.onClose(); }}>
    <DialogContent ref={popupRef} showCloseButton={false} initialFocus={() => isMobile ? popupRef.current : searchInputRef.current} aria-describedby={undefined}
      className="flex max-h-[min(calc(100dvh-2rem),36rem)] min-h-0 w-90 max-w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-90 lg:w-90 lg:max-w-90 lg:rounded-2xl" data-testid="all-models-picker">
      <DialogTitle className="sr-only">Models</DialogTitle>
      <ModelPickerPanel searchInputRef={searchInputRef} options={options} current={props.current} behaviorValue={behaviorValue}
        onSelect={(option, behavior) => choice.choose(option, () => {
          props.onSelect({ providerID: option.providerID, modelID: option.modelID });
          if (behavior) props.onBehaviorChange({ providerID: option.providerID, modelID: option.modelID }, behavior.variant);
        })}
        onBehaviorChange={(value) => props.onBehaviorChange(props.current, value)}
        catalogState={catalogState} retainedSelection={retained}
        onConnectProvider={props.onOpenSettings}
        onOpenProviderSettings={openSettings}
        onSetWorkspaceDefault={props.onSetWorkspaceDefault ?? setWorkspaceDefault} />
    </DialogContent>
  </Dialog>;
}
