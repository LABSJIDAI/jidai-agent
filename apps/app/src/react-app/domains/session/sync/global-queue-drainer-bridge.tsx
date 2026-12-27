/** @jsxImportSource react */
import { useEffect } from "react";

import { startGlobalQueueDrainer } from "./global-queue-drainer";
import { startQueuedDraftPersistence } from "./queued-draft-persistence";

export function GlobalQueueDrainerBridge() {
  useEffect(() => startQueuedDraftPersistence(), []);
  useEffect(() => startGlobalQueueDrainer(), []);
  return null;
}
