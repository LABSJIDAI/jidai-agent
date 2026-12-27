import { Maximize2, X } from "@/brand/icons";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";
import { WorkbenchPaneStatus } from "./workbench-pane-status";

export function WorkbenchPaneHeader(props: {
  pane: "primary" | "secondary";
  session: { sessionId: string; title?: string };
  workspaceTitle: string;
  showWorkspace: boolean;
  focused: boolean;
  onFocus: () => void;
  onClose: () => void;
  onExpand?: () => void;
  status?: string;
  attentionLabel?: string;
}) {
  const title = props.session.title?.trim() || t("session.default_title");
  const expandLabel = t("session_management.expand_side_chat");
  const closeLabel = t("session_management.close_split_view");
  return (
    <div
      className={cn("flex h-10 shrink-0 items-center gap-1 border-b border-border px-3", props.focused && "bg-muted/40")}
      data-workbench-pane-header={props.pane}
      data-workbench-pane-workspace-name={props.workspaceTitle}
    >
      <button type="button" className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden text-left text-xs" onClick={props.onFocus}>
        {props.pane === "secondary" ? <WorkbenchPaneStatus status={props.status} attentionLabel={props.attentionLabel} /> : null}
        <span className="min-w-0 truncate" title={title}>{title}</span>
        {props.showWorkspace ? <span className="shrink-0 max-w-[35%] truncate text-muted-foreground">{props.workspaceTitle}</span> : null}
      </button>
      {props.pane === "secondary" ? <div className="flex shrink-0 items-center gap-0.5">
        <Button variant="ghost" size="icon-xs" disabled={!props.onExpand} aria-label={expandLabel} title={expandLabel} onClick={props.onExpand}>
          <Maximize2 />
        </Button>
        <Button variant="ghost" size="icon-xs"
          aria-label={closeLabel} title={closeLabel} onClick={props.onClose}>
          <X />
        </Button>
      </div> : null}
    </div>
  );
}
