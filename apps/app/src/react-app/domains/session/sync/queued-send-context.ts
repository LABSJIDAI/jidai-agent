import type { JidaiServerClient } from "@/app/lib/jidai-server";
import type { ModelRef } from "@/app/types";

export type QueuedSendContext = {
  owner?: string;
  workspaceId: string;
  workspaceRoot: string;
  engineUrl: string;
  jidaiToken: string;
  client: JidaiServerClient;
  agent: string | null;
  variant: string | null;
  model: ModelRef | null;
  environmentRuntimeKey: string | null;
  localRuntime?: boolean;
  isCurrent?: () => boolean;
  afterMessageId?: () => string | null;
};

const queuedSendContexts = new Map<string, QueuedSendContext>();
const listeners = new Set<() => void>();

export function setQueuedSendContext(sessionId: string, context: QueuedSendContext) {
  queuedSendContexts.set(sessionId, context);
  for (const listener of listeners) listener();
}

export function getQueuedSendContext(sessionId: string) {
  return queuedSendContexts.get(sessionId);
}

export function clearQueuedSendContext(sessionId: string) {
  if (!queuedSendContexts.delete(sessionId)) return;
  for (const listener of listeners) listener();
}

export function subscribeQueuedSendContext(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
