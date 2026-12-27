import { useEffect } from "react";

import { recordInspectorEvent } from "../../../app/lib/app-inspector";
import type { JidaiServerClient } from "../../../app/lib/jidai-server";
import { unwrap } from "../../../app/lib/engine-client";
import type { Client, McpServerEntry, McpStatusMap } from "../../../app/types";
import { attemptSilentMcpReauth } from "./mcp-silent-reauth";

const INTERVAL_MS = 5 * 60 * 1000;
const FOCUS_THROTTLE_MS = 2 * 60 * 1000;
const TIMEOUT_MS = 2 * 60 * 1000;

const inFlight = new Set<string>();

async function reconnectMcpServers(input: {
  client: Pick<JidaiServerClient, "listMcp">;
  workspaceId: string;
  engineApi: Client;
  directory: string;
}): Promise<void> {
  const listed = await input.client.listMcp(input.workspaceId);
  const servers = listed.items.map((entry) => ({
    name: entry.name,
    config: entry.config as McpServerEntry["config"],
  }));
  if (servers.length === 0) return;

  const statuses = unwrap(await input.engineApi.mcp.status({ directory: input.directory })) as McpStatusMap;
  await attemptSilentMcpReauth({
    client: input.engineApi,
    directory: input.directory,
    servers,
    statuses,
  });
}

/** Connects tool servers again whose sign-in has run out, without asking, as long as a saved sign-in is enough for it. */
export function useSessionMcpReauth(input: {
  client: JidaiServerClient | null;
  workspaceId: string | null;
  engineApi: Client | null;
  directory: string;
  engineReloadBusy: boolean;
}): void {
  const { client, engineApi, engineReloadBusy } = input;
  const workspaceId = input.workspaceId?.trim() ?? "";
  const directory = input.directory.trim();

  useEffect(() => {
    if (engineReloadBusy || !client || !engineApi || !workspaceId || !directory) return;
    const key = JSON.stringify([client.baseUrl, workspaceId]);
    let cancelled = false;
    let lastCompletedAt: number | null = null;
    let busyRetryTimer: number | undefined;

    const tick = async () => {
      if (cancelled) return;
      if (inFlight.has(key)) {
        window.clearTimeout(busyRetryTimer);
        busyRetryTimer = window.setTimeout(() => void tick(), 250);
        return;
      }
      inFlight.add(key);
      let timer: number | undefined;
      try {
        await Promise.race([
          reconnectMcpServers({ client, workspaceId, engineApi, directory }).catch(() => {
            recordInspectorEvent("mcp.session_reauth_failed", { workspaceId });
          }),
          new Promise((resolve) => { timer = window.setTimeout(resolve, TIMEOUT_MS); }),
        ]);
      } finally {
        window.clearTimeout(timer);
        inFlight.delete(key);
      }
      lastCompletedAt = Date.now();
    };

    void tick();
    const handleOnline = () => void tick();
    const handleFocus = () => {
      if (document.visibilityState !== "visible") return;
      if (lastCompletedAt !== null && Date.now() - lastCompletedAt < FOCUS_THROTTLE_MS) return;
      void tick();
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("focus", handleFocus);
    const interval = window.setInterval(() => void tick(), INTERVAL_MS);
    return () => {
      cancelled = true;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("focus", handleFocus);
      window.clearInterval(interval);
      window.clearTimeout(busyRetryTimer);
    };
  }, [client, directory, engineApi, engineReloadBusy, workspaceId]);
}
