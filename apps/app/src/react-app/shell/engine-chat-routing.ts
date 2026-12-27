import type { ResolvedWorkspaceEndpoint } from "@/app/lib/workspace-endpoint";

export function engineChatRouting(
  routingByServer: Record<string, boolean>,
  endpoint: Pick<ResolvedWorkspaceEndpoint, "baseUrl" | "token" | "client"> | null | undefined,
): boolean | undefined {
  if (endpoint && !endpoint.client) return true;
  return routingByServer[JSON.stringify([endpoint?.baseUrl, endpoint?.token])];
}
