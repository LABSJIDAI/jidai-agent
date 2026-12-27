import type { UndeliveredInput } from "@/app/lib/engine-v2-adapter";
import { getComposerAttachments, getComposerDraft, getComposerMentions, getComposerPasteParts, useComposerStateStore, type ComposerSessionState } from "../surface/composer-state-store";
import { composerWithWithdrawnFollowUps } from "../surface/composer/undelivered-follow-ups";

export function restoreUndeliveredInput(sessionId: string, owner: string, input: readonly UndeliveredInput[]) {
  const state = useComposerStateStore.getState();
  const withdrawn = new Set(input.map((item) => item.id));
  const pending = state.pendingMessages[owner] ?? [];
  const sent = new Map(pending.map((item) => [item.serverMessageId ?? item.draft.messageId, item.composer]));
  const current: ComposerSessionState = {
    draft: getComposerDraft(state, sessionId),
    attachments: getComposerAttachments(state, sessionId),
    mentions: getComposerMentions(state, sessionId),
    pasteParts: getComposerPasteParts(state, sessionId),
    revertMessageId: null,
  };
  const restored = composerWithWithdrawnFollowUps(current, input, sent);
  state.setDraft(sessionId, restored.draft);
  state.setAttachments(sessionId, restored.attachments);
  state.setMentions(sessionId, restored.mentions);
  state.setPasteParts(sessionId, restored.pasteParts);
  useComposerStateStore.setState((currentState) => ({
    pendingMessages: { ...currentState.pendingMessages,
      [owner]: (currentState.pendingMessages[owner] ?? []).filter((item) => !withdrawn.has(item.serverMessageId ?? item.draft.messageId ?? "")),
    },
  }));
}

