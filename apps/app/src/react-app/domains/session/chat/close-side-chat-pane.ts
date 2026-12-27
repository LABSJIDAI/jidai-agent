
import { getSessionDraft } from "../sync/draft-store";
import { composerSessionHasContent, useComposerStateStore } from "../surface/composer-state-store";
import { newSessionDraftOwnerKey } from "./new-session-destination";
import { usePendingConversationStore } from "./pending-conversation-store";
import type { WorkbenchSessionTab } from "./workbench-store";

export function hasSideChatDraftContent(pane: WorkbenchSessionTab, scope?: string | null) {
  if (!pane.draftDestination) return false;
  if (pane.pendingConversationId && usePendingConversationStore.getState().conversations[pane.pendingConversationId]) return true;
  const key = newSessionDraftOwnerKey(scope, pane.draftDestination);
  return Boolean((key && composerSessionHasContent(useComposerStateStore.getState().sessions[key]))
    || getSessionDraft(scope, pane.workspaceId, pane.sessionId)?.text.trim());
}
