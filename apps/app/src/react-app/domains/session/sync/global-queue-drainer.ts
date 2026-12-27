import type { SessionStatus } from "@opencode-ai/sdk/v2/client";

import { observeTaskTurnSnapshot, trackTaskTurn, taskTurns, taskTurnScope } from "./task-turn-analytics";
import { getReactQueryClient } from "@/react-app/infra/query-client";
import { ensureProviderListQuery } from "@/react-app/infra/provider-list-query";
import { sendWithModelUnavailableRetry } from "./model-unavailable-retry";
import { createClient, createPromptMessageID, isPromptAdmissionUnknown, readPromptAdmission } from "@/app/lib/engine-client";
import { shellInSession } from "@/app/lib/engine-session";
import { composeNativeSessionSnapshot, getNativeSession, getNativeSessionMessages } from "@/app/lib/engine-session-native";
import { hasTerminalSessionReply, sendSessionCommand, sessionHasPendingSubmission, sessionWorkHeld, submitAfterInterruption, submitImmediateSessionTurn } from "@/app/lib/engine-interruption";
import { createClientV2, isEngineV2BaseUrl } from "@/app/lib/engine-v2-adapter";
import type { ComposerDraft, ModelRef } from "@/app/types";
import { readStoredDefaultModel } from "@/react-app/kernel/model-config";
import { useSessionActivityStore } from "../status/session-activity-store";
import { useSessionManagementStore } from "../sidebar/session-management-store";
import {
  getComposerQueuedDrafts,
  getNextComposerQueuedDraft,
  useComposerStateStore,
} from "../surface/composer-state-store";
import {
  canAdmitNextQueuedItem,
  assertQueuedSendCurrent,
  claimQueuedSend,
  dispatchQueuedDrain,
  getQueuedDrainState,
  hasPendingQueuedAdmission,
  getQueuedSendGeneration,
  nextObservationProbeAt,
  subscribeQueuedDrain,
} from "../surface/queued-drain-machine";
import { hasComposerAutoSend } from "../surface/composer-auto-send";
import { getSessionModelSelection, useSessionModelStore } from "../surface/session-model-store";
import { restoreSessionModel } from "../surface/use-restore-session-model";
import { draftToParts } from "./draft-parts";
import { buildJidaiSessionSystemContext } from "./env-context";
import {
  clearQueuedSendContext,
  getQueuedSendContext,
  subscribeQueuedSendContext,
  type QueuedSendContext,
} from "./queued-send-context";
import { submitAfterDismissingSessionQuestions } from "./session-question-dismissal";
import { ensureWorkspaceSessionSync, trackWorkspaceSessionSync } from "./session-sync";

type WatchedSession = {
  sessionId: string;
  context: QueuedSendContext;
  releaseWorkspaceSync: () => void;
  releaseSessionSync: () => void;
  unsubscribeDrain: () => void;
  initialStatusController: AbortController;
  probeController: AbortController | null;
  probeTimer: ReturnType<typeof setTimeout> | null;
  lastObservedStatus: SessionStatus | null;
  lastProbeAt: number | null;
  probeInFlight: boolean;
  sendInFlight: boolean;
};

const watchedSessions = new Map<string, WatchedSession>();
let startRefs = 0;
let unsubscribeComposerStore: (() => void) | null = null;
let unsubscribeContexts: (() => void) | null = null;

function sameContext(left: QueuedSendContext, right: QueuedSendContext) {
  return left.owner === right.owner && left.workspaceId === right.workspaceId
    && left.workspaceRoot === right.workspaceRoot
    && left.engineUrl === right.engineUrl
    && left.jidaiToken === right.jidaiToken
    && left.client === right.client
    && left.agent === right.agent
    && left.variant === right.variant
    && left.model?.providerID === right.model?.providerID
    && left.model?.modelID === right.model?.modelID
    && left.environmentRuntimeKey === right.environmentRuntimeKey;
}

function serializeSDKError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (typeof error === "object" && error !== null) {
    try {
      const serialized = JSON.stringify(error);
      if (serialized) return serialized;
    } catch {
      const message = Reflect.get(error, "message");
      return typeof message === "string" ? message : String(error);
    }
  }
  return String(error);
}

function readStoredDefaultModelSafely(): ModelRef | null {
  try {
    return readStoredDefaultModel();
  } catch {
    return null;
  }
}

async function performQueuedDraftSend(
  context: QueuedSendContext,
  sessionId: string,
  draft: ComposerDraft,
  generation: number,
  transport?: { desktopTransport: "main" },
  steer = false,
): Promise<"sent" | "cancelled"> {
  assertQueuedSendCurrent(sessionId, generation);
  const text = draft.text.trim();
  if (!text && draft.attachments.length === 0 && !draft.command) return "cancelled";
  const session = await getNativeSession({ engineUrl: context.engineUrl, token: context.jidaiToken, ...transport }, sessionId);
  assertQueuedSendCurrent(sessionId, generation);
  if (session.time.archived || sessionWorkHeld(context.engineUrl, sessionId) || context.isCurrent?.() === false) return "cancelled";
  restoreSessionModel(sessionId, session);

  const sessionModelSelection = getSessionModelSelection(sessionId);
  const sendModel = sessionModelSelection?.model ?? context.model ?? readStoredDefaultModelSafely();
  const sendVariant = sessionModelSelection ? sessionModelSelection.variant : context.variant;
  const createEngineClient = isEngineV2BaseUrl(context.engineUrl) ? createClientV2 : createClient;
  const engineApi = createEngineClient(
    context.engineUrl,
    context.workspaceRoot || undefined,
    { token: context.jidaiToken, mode: "jidai" },
    transport,
  );

  if (context.isCurrent?.() === false) return "cancelled";
  const turn = trackTaskTurn({ baseUrl: context.engineUrl, sessionId, draft,
    origin: steer ? "steer" : "queue", model: sendModel, textLength: text.length });
  try {
    if (draft.mode === "shell") {
      await turn.send(() => shellInSession(engineApi, sessionId, text, { messageID: draft.messageId }));
      return "sent";
    }

    const command = draft.command;
    if (command) {
      const result = await turn.send(() => sendSessionCommand(context.engineUrl, engineApi, {
        sessionID: sessionId,
        messageID: draft.messageId,
        command: command.name,
        arguments: command.arguments,
      }));
      if (result.error) throw new Error(serializeSDKError(result.error));
      return "sent";
    }

    const parts = await draftToParts(draft, context.workspaceRoot, sessionId, {
      client: context.client,
      workspaceId: context.workspaceId,
    });
    assertQueuedSendCurrent(sessionId, generation);
    const system = await buildJidaiSessionSystemContext(context.client, {
      workspaceId: context.workspaceId,
      cacheKey: sessionId,
      runtimeKey: context.environmentRuntimeKey,
      ...transport,
    });
    assertQueuedSendCurrent(sessionId, generation);
    if (sessionWorkHeld(context.engineUrl, sessionId) || context.isCurrent?.() === false) { turn.cancel(); return "cancelled"; }
    const result = await turn.send(() => sendWithModelUnavailableRetry({
      request: {
        sessionID: sessionId,
        messageID: draft.messageId,
        parts,
        model: sendModel ?? undefined,
        agent: context.agent ?? undefined,
        ...(sendVariant ? { variant: sendVariant } : {}),
        system,
      },
      send: (request) => engineApi.session.promptAsync(request),
      refreshModels: () => ensureProviderListQuery(getReactQueryClient(), {
        client: engineApi,
        baseUrl: context.engineUrl,
        directory: context.workspaceRoot,
        force: true,
      }),
      assertCurrent: () => {
        assertQueuedSendCurrent(sessionId, generation);
        if (sessionWorkHeld(context.engineUrl, sessionId) || context.isCurrent?.() === false) {
          throw new Error("Send context changed.");
        }
      },
    }));
    if (result.error) {
      if (isPromptAdmissionUnknown(result.error)) throw result.error;
      throw new Error(serializeSDKError(result.error));
    }
    assertQueuedSendCurrent(sessionId, generation);
    if (sendModel) {
      useSessionModelStore.getState().setModel(sessionId, sendModel, sendVariant ?? null);
    }
    return "sent";
  } catch (error) {
    if (getQueuedSendGeneration(sessionId) !== generation && !isPromptAdmissionUnknown(error)) turn.cancel();
    else turn.reject(error);
    throw error;
  }
}

function withoutRevertTarget(draft: ComposerDraft): ComposerDraft {
  if (!draft.revertMessageId) return draft;
  return { ...draft, revertMessageId: undefined };
}

function revokeAttachmentPreview(attachment: { previewUrl?: string }) {
  if (!attachment.previewUrl || typeof URL === "undefined" || typeof URL.revokeObjectURL !== "function") return;
  URL.revokeObjectURL(attachment.previewUrl);
}

function armObservationProbe(watched: WatchedSession) {
  if (watchedSessions.get(watched.sessionId) !== watched) return;
  if (watched.probeTimer !== null) {
    clearTimeout(watched.probeTimer);
    watched.probeTimer = null;
  }
  if (watched.probeInFlight) return;

  const probeAt = nextObservationProbeAt(
    getQueuedDrainState(watched.sessionId),
    watched.lastProbeAt,
  );
  if (probeAt === null) return;

  watched.probeTimer = setTimeout(() => {
    watched.probeTimer = null;
    const startedAt = Date.now();
    watched.lastProbeAt = startedAt;
    watched.probeInFlight = true;
    const controller = new AbortController();
    watched.probeController = controller;
    void (async () => {
      const phase = getQueuedDrainState(watched.sessionId).phase;
      if (phase.kind === "admission_unknown") {
        const createEngineClient = isEngineV2BaseUrl(watched.context.engineUrl) ? createClientV2 : createClient;
        const client = createEngineClient(watched.context.engineUrl, watched.context.workspaceRoot || undefined, {
          token: watched.context.jidaiToken, mode: "jidai",
        });
        const admission = await readPromptAdmission(client, watched.sessionId, phase.messageID);
        if (watchedSessions.get(watched.sessionId) !== watched) return;
        if (admission === "accepted") {
          taskTurns.user(taskTurnScope(watched.context.engineUrl, watched.sessionId), phase.messageID);
          getComposerQueuedDrafts(useComposerStateStore.getState(), watched.sessionId)
            .find((item) => item.id === phase.itemId)?.draft.attachments.forEach(revokeAttachmentPreview);
          useComposerStateStore.getState().removeQueuedDraft(watched.sessionId, phase.itemId);
          dispatchQueuedDrain(watched.sessionId, {
            type: "admission_observed", itemId: phase.itemId, messageID: phase.messageID, at: Date.now(),
          });
        } else if (admission === "absent") {
          taskTurns.notAdmitted(taskTurnScope(watched.context.engineUrl, watched.sessionId), phase.messageID);
          dispatchQueuedDrain(watched.sessionId, { type: "admission_rejected", itemId: phase.itemId, messageID: phase.messageID });
        }
        return;
      }
      const snapshot = await composeNativeSessionSnapshot(
        {
          engineUrl: watched.context.engineUrl,
          token: watched.context.jidaiToken,
        },
        watched.sessionId,
        { limit: 140, signal: controller.signal },
      );
      if (watchedSessions.get(watched.sessionId) !== watched) return;
      observeTaskTurnSnapshot(watched.context.engineUrl, snapshot);
      watched.lastObservedStatus = snapshot.status;
      if (snapshot.status.type === "idle") {
        const phase = getQueuedDrainState(watched.sessionId).phase;
        sessionHasPendingSubmission(watched.context.engineUrl, watched.sessionId, snapshot.messages);
        dispatchQueuedDrain(watched.sessionId, {
          type: "idle_reconciled",
          observedAt: startedAt,
          terminalObserved: phase.kind === "awaiting_observation" && Boolean(phase.messageID && hasTerminalSessionReply(snapshot.messages, watched.sessionId, phase.messageID)),
        });
      } else {
        dispatchQueuedDrain(watched.sessionId, { type: "busy_observed" });
      }
    })().catch(() => {
    }).finally(() => {
      if (watchedSessions.get(watched.sessionId) !== watched) return;
      watched.probeInFlight = false;
      watched.probeController = null;
      armObservationProbe(watched);
    });
  }, Math.max(0, probeAt - Date.now()));
}

function handleObservedStatus(watched: WatchedSession, status: SessionStatus) {
  if (watchedSessions.get(watched.sessionId) !== watched) return;
  watched.lastObservedStatus = status;
  if (status.type !== "idle") {
    dispatchQueuedDrain(watched.sessionId, { type: "busy_observed" });
    return;
  }
  if (getQueuedDrainState(watched.sessionId).phase.kind === "running") {
    dispatchQueuedDrain(watched.sessionId, {
      type: "idle_reconciled",
      observedAt: Date.now(),
    });
  }
  void attemptDrain(watched.sessionId);
}

function releaseWatchedSession(watched: WatchedSession, clearContext: boolean) {
  if (watchedSessions.get(watched.sessionId) === watched) {
    watchedSessions.delete(watched.sessionId);
  }
  if (watched.probeTimer !== null) clearTimeout(watched.probeTimer);
  watched.initialStatusController.abort();
  watched.probeController?.abort();
  watched.unsubscribeDrain();
  watched.releaseSessionSync();
  watched.releaseWorkspaceSync();
  if (clearContext) clearQueuedSendContext(watched.sessionId);
}

function watchSession(sessionId: string, context: QueuedSendContext) {
  const initialStatusController = new AbortController();
  const watched: WatchedSession = {
    sessionId,
    context,
    releaseWorkspaceSync: () => {},
    releaseSessionSync: () => {},
    unsubscribeDrain: () => {},
    initialStatusController,
    probeController: null,
    probeTimer: null,
    lastObservedStatus: null,
    lastProbeAt: null,
    probeInFlight: false,
    sendInFlight: false,
  };
  const input = {
    workspaceId: context.workspaceId,
    baseUrl: context.engineUrl,
    jidaiToken: context.jidaiToken,
    onSessionStatus: (update: { sessionId: string; status: SessionStatus }) => {
      if (update.sessionId === sessionId) handleObservedStatus(watched, update.status);
    },
  };
  watched.releaseWorkspaceSync = ensureWorkspaceSessionSync(input);
  watched.releaseSessionSync = trackWorkspaceSessionSync(input, sessionId);
  watchedSessions.set(sessionId, watched);
  watched.unsubscribeDrain = subscribeQueuedDrain(sessionId, () => {
    armObservationProbe(watched);
    void attemptDrain(sessionId);
    if (!hasPendingQueuedAdmission(getQueuedDrainState(sessionId))
      && !watched.sendInFlight && getComposerQueuedDrafts(useComposerStateStore.getState(), sessionId).length === 0) {
      releaseWatchedSession(watched, true);
    }
  });
  armObservationProbe(watched);

  void composeNativeSessionSnapshot(
    { engineUrl: context.engineUrl, token: context.jidaiToken },
    sessionId,
    { limit: 140, signal: initialStatusController.signal },
  ).then((snapshot) => {
    if (watched.lastObservedStatus === null) handleObservedStatus(watched, snapshot.status);
  }).catch(() => {
  });
}

function reconcileWatchedSessions() {
  if (startRefs === 0) return;
  const queuedDrafts = useComposerStateStore.getState().queuedDrafts;

  for (const [sessionId, watched] of [...watchedSessions]) {
    const queuedItems = queuedDrafts[sessionId] ?? [];
    const context = getQueuedSendContext(sessionId);
    if (watched.sendInFlight) continue;
    if ((queuedItems.length === 0 && !hasPendingQueuedAdmission(getQueuedDrainState(sessionId))) || !context) {
      releaseWatchedSession(watched, queuedItems.length === 0);
      continue;
    }
    if (!sameContext(watched.context, context)) {
      releaseWatchedSession(watched, false);
      watchSession(sessionId, context);
    }
  }

  for (const [sessionId, queuedItems] of Object.entries(queuedDrafts)) {
    if (queuedItems.length === 0 || watchedSessions.has(sessionId)) continue;
    const context = getQueuedSendContext(sessionId);
    if (context) watchSession(sessionId, context);
  }

  for (const [sessionId] of [...watchedSessions]) void attemptDrain(sessionId);
}

async function attemptDrain(sessionId: string) {
  const watched = watchedSessions.get(sessionId);
  if (!watched || watched.sendInFlight) return;
  const context = getQueuedSendContext(sessionId);
  if (!context) return;
  const nextItem = getNextComposerQueuedDraft(useComposerStateStore.getState(), sessionId, context.owner, getQueuedSendGeneration(sessionId));
  if (!nextItem || hasComposerAutoSend(sessionId)
    || (context.owner && hasComposerAutoSend(sessionId, context.owner))) return;
  if (!nextItem.steer && watched.lastObservedStatus?.type !== "idle") return;
  if (sessionWorkHeld(context.engineUrl, sessionId)) return;
  if (!canAdmitNextQueuedItem(getQueuedDrainState(sessionId), Boolean(nextItem.steer))) return;

  const draft = { ...withoutRevertTarget(nextItem.draft), messageId: nextItem.draft.messageId ?? createPromptMessageID() };
  if (!claimQueuedSend(sessionId, nextItem.id, Boolean(nextItem.steer))) return;
  const generation = getQueuedSendGeneration(sessionId);
  watched.sendInFlight = true;
  const replacement = nextItem.steer ? taskTurns.intent(taskTurnScope(context.engineUrl, sessionId), "superseded") : undefined;

  try {
    const sendContext = nextItem.steer ? { ...context, agent: nextItem.steer.agent } : context;
    const transport: { desktopTransport: "main" } | undefined = nextItem.steer ? { desktopTransport: "main" } : undefined;
    const send = () => performQueuedDraftSend(sendContext, sessionId, draft, generation, transport, Boolean(nextItem.steer));
    const outcome = await (async () => {
      if (!nextItem.steer) return submitAfterInterruption(context.engineUrl, sessionId, send, draft.messageId);
      const createEngineClient = isEngineV2BaseUrl(context.engineUrl) ? createClientV2 : createClient;
      const client = createEngineClient(context.engineUrl, context.workspaceRoot || undefined, { token: context.jidaiToken, mode: "jidai" }, transport);
      const directory = context.workspaceRoot || undefined;
      return submitAfterDismissingSessionQuestions({ client, workspaceId: context.workspaceId, sessionId, directory }, () => {
        assertQueuedSendCurrent(sessionId, generation);
        if (sessionWorkHeld(context.engineUrl, sessionId)) throw new Error("This conversation is being archived.");
      }, () => submitAfterInterruption(context.engineUrl, sessionId, send, draft.messageId), async () => {
        const messages = await getNativeSessionMessages({ engineUrl: context.engineUrl, token: context.jidaiToken, ...transport }, sessionId, { limit: 140 });
        assertQueuedSendCurrent(sessionId, generation);
        return submitImmediateSessionTurn(context.engineUrl, client, sessionId, messages, send, { directory, messageID: draft.messageId });
      });
    })();
    if (outcome === "cancelled") {
      dispatchQueuedDrain(sessionId, { type: "send_error", itemId: nextItem.id });
      return;
    }
    if (outcome === "sent") {
      replacement?.confirm();
      useComposerStateStore.getState().removeQueuedDraft(sessionId, nextItem.id);
      useSessionManagementStore.getState().noteActivity(sessionId);
    }
    dispatchQueuedDrain(sessionId, {
      type: "send_result",
      itemId: nextItem.id,
      outcome,
      at: Date.now(),
      terminalObserved: draft.mode === "shell",
      deferredMessageID: draft.command ? draft.messageId : undefined,
    });
    draft.attachments.forEach(revokeAttachmentPreview);
    if (getQueuedSendGeneration(sessionId) !== generation) return;
    useSessionActivityStore.getState().setRunStatus(
      context.workspaceId,
      sessionId,
      { type: "busy" },
    );
  } catch (error) {
    if (isPromptAdmissionUnknown(error)) {
      dispatchQueuedDrain(sessionId, {
        type: "send_unknown", itemId: nextItem.id, messageID: draft.messageId, at: Date.now(), deferred: Boolean(draft.command),
      });
    } else if (getQueuedSendGeneration(sessionId) !== generation) {
      dispatchQueuedDrain(sessionId, { type: "send_result", itemId: nextItem.id, outcome: "cancelled", at: Date.now() });
      draft.attachments.forEach(revokeAttachmentPreview);
    } else {
      dispatchQueuedDrain(sessionId, { type: "send_error", itemId: nextItem.id });
    }
  } finally {
    replacement?.clear();
    watched.sendInFlight = false;
    if (startRefs > 0) {
      reconcileWatchedSessions();
    }
    if (getComposerQueuedDrafts(useComposerStateStore.getState(), sessionId).length === 0
      && !hasPendingQueuedAdmission(getQueuedDrainState(sessionId))) {
      clearQueuedSendContext(sessionId);
    }
  }
}

function stopGlobalQueueDrainer() {
  unsubscribeComposerStore?.();
  unsubscribeContexts?.();
  unsubscribeComposerStore = null;
  unsubscribeContexts = null;
  for (const watched of [...watchedSessions.values()]) {
    releaseWatchedSession(watched, false);
  }
}

export function startGlobalQueueDrainer(): () => void {
  taskTurns.recover();
  startRefs += 1;
  if (startRefs === 1) {
    unsubscribeComposerStore = useComposerStateStore.subscribe(reconcileWatchedSessions);
    unsubscribeContexts = subscribeQueuedSendContext(reconcileWatchedSessions);
    reconcileWatchedSessions();
  }

  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    startRefs = Math.max(0, startRefs - 1);
    if (startRefs === 0) stopGlobalQueueDrainer();
  };
}
