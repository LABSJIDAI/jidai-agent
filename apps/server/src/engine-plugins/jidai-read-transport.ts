import type { SessionActivity } from "./session-activity.js";
import { AsyncLocalStorage } from "node:async_hooks";

export type JidaiEngine = "v1" | "v2";

export type JidaiEngineReader = {
  engine: JidaiEngine;
  activity?(workspaceId: string, sessionId: string): Promise<SessionActivity>;
  get(path: string): Promise<unknown>;
};

export type JidaiReadTransport = {
  engine?: JidaiEngine;
  activity?(workspaceId: string, sessionId: string): Promise<SessionActivity>;
  get(path: string): Promise<unknown>;
  other?: JidaiEngineReader;
  post(path: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<unknown>;
  send?(method: "POST" | "PATCH" | "DELETE", path: string, body?: Record<string, unknown>): Promise<unknown>;
};

export const jidaiReadTransport = new AsyncLocalStorage<JidaiReadTransport>();
