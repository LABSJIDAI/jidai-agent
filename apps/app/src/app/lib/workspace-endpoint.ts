import type { WorkspaceInfo } from "./desktop";
import {
  buildJidaiWorkspaceBaseUrl,
  createJidaiServerClient,
  type JidaiServerClient,
} from "./jidai-server";

export type ResolvedWorkspaceEndpoint = {
  baseUrl: string;
  token: string;
  workspaceId: string;
  client: JidaiServerClient | null;
  mountedBaseUrl: string;
  engineUrl: string;
};

export type ServerWorkspaceEndpoint = ResolvedWorkspaceEndpoint & { client: JidaiServerClient };

export function hasServerClient(
  endpoint: ResolvedWorkspaceEndpoint | null | undefined,
): endpoint is ServerWorkspaceEndpoint {
  return Boolean(endpoint?.client);
}

export type LocalServerHandle = {
  baseUrl: string | null | undefined;
  token: string | null | undefined;
};

type WorkspaceEndpointInput = Pick<WorkspaceInfo, "id"> | null | undefined;

export function resolveWorkspaceEndpoint(
  workspace: WorkspaceEndpointInput,
  localServer: LocalServerHandle,
): ResolvedWorkspaceEndpoint | null {
  if (!workspace) return null;

  const localBaseUrl = (localServer.baseUrl ?? "").trim();
  if (!localBaseUrl) return null;
  const localToken = (localServer.token ?? "").trim();
  const workspaceId = workspace.id.trim();
  const client = createJidaiServerClient({
    baseUrl: localBaseUrl,
    token: localToken || undefined,
  });
  const mountedBaseUrl = (
    buildJidaiWorkspaceBaseUrl(localBaseUrl, workspaceId) ?? localBaseUrl
  ).replace(/\/+$/, "");
  return {
    baseUrl: localBaseUrl,
    token: localToken,
    workspaceId,
    client,
    mountedBaseUrl,
    engineUrl: `${mountedBaseUrl}/engine1`,
  };
}

export function resolveEngineRootEndpoint(
  localServer: LocalServerHandle,
): { engineUrl: string; token: string } | null {
  const baseUrl = (localServer.baseUrl ?? "").trim().replace(/\/+$/, "");
  const token = (localServer.token ?? "").trim();
  if (!baseUrl || !token) return null;
  return { engineUrl: `${baseUrl}/engine1`, token };
}
