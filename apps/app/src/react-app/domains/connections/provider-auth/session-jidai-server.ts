import {
  createJidaiServerClient,
  isLoopbackJidaiServerUrl,
  readJidaiServerSettings,
  type JidaiServerClient,
} from "@/app/lib/jidai-server";
import type { ResolvedWorkspaceEndpoint } from "@/app/lib/workspace-endpoint";
import type { ProviderAuthJidaiServer } from "./store";

type SessionJidaiServerSnapshot = ReturnType<ProviderAuthJidaiServer["getSnapshot"]>;

export type SessionServerEndpoint = Pick<ResolvedWorkspaceEndpoint, "baseUrl" | "token" | "client">;

export type CreateSessionJidaiServerInput = {
  endpoint: () => SessionServerEndpoint | null;
  hostToken?: () => string;
  generation?: () => number | null;
};

function resolveHostToken(endpoint: SessionServerEndpoint, live: string): string {
  if (!isLoopbackJidaiServerUrl(endpoint.baseUrl)) return "";
  if (live) return live;
  return readJidaiServerSettings().hostToken?.trim() ?? "";
}

export function createSessionJidaiServer(
  input: CreateSessionJidaiServerInput,
): ProviderAuthJidaiServer {
  let clientCacheKey = "";
  let clientCacheValue: JidaiServerClient | null = null;

  const hostAwareClient = (endpoint: SessionServerEndpoint, client: JidaiServerClient, hostToken: string): JidaiServerClient => {
    if (!hostToken) return client;
    const key = `${endpoint.baseUrl}\u001f${endpoint.token}\u001f${hostToken}`;
    if (key !== clientCacheKey || !clientCacheValue) {
      clientCacheKey = key;
      clientCacheValue = createJidaiServerClient({
        baseUrl: endpoint.baseUrl,
        token: endpoint.token || undefined,
        hostToken,
      });
    }
    return clientCacheValue;
  };

  return {
    getSnapshot: (): SessionJidaiServerSnapshot => {
      const endpoint = input.endpoint();
      const client = endpoint?.client;
      if (!endpoint || !client) {
        return {
          jidaiServerStatus: "disconnected",
          jidaiServerClient: null,
          jidaiServerCapabilities: null,
        };
      }
      if (!isLoopbackJidaiServerUrl(endpoint.baseUrl)) {
        return {
          jidaiServerStatus: "connected",
          jidaiServerClient: client,
          jidaiServerCapabilities: { config: { read: true, write: true } },
        };
      }
      const hostToken = resolveHostToken(endpoint, input.hostToken?.().trim() ?? "");
      return {
        jidaiServerStatus: "connected",
        jidaiServerClient: hostAwareClient(endpoint, client, hostToken),
        jidaiServerHostInfo: { generation: input.generation?.() ?? null },
        jidaiServerCapabilities: {
          config: { read: true, write: true },
        },
      };
    },
  };
}
