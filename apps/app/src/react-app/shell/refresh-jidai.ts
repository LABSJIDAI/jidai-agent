import type { QueryClient } from "@tanstack/react-query";

/** Sent when the person asks for everything to be read again. */
export const refreshRequestedEvent = "jidai-refresh-requested";

export function refreshJidai(input: {
  queryClient: QueryClient;
  workspaceIds: readonly string[];
  reloadWorkspaceSessions: (workspaceId: string) => Promise<unknown> | void;
}): void {
  void input.queryClient.invalidateQueries();
  for (const workspaceId of input.workspaceIds) void input.reloadWorkspaceSessions(workspaceId);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(refreshRequestedEvent));
}
