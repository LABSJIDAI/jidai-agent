import { isEngineV2BaseUrl } from "@/app/lib/engine-v2-adapter";

export function liveProviderSyncStatusQueryKey(baseUrl: string) {
  return ["live-provider-sync-status", baseUrl] as const;
}

export type LiveProviderSyncStatus = {
  enabled: boolean;
  chatRouting: boolean;
  liveProviderSync?: boolean;
};

export function usesLiveProviderSync(input: {
  baseUrl: string;
  status?: LiveProviderSyncStatus | null;
}) {
  if (!isEngineV2BaseUrl(input.baseUrl)) return false;
  if (typeof input.status?.liveProviderSync === "boolean") {
    return input.status.enabled && input.status.chatRouting && input.status.liveProviderSync;
  }
  return false;
}

export function shouldRefreshProvidersForReloadEvent(liveProviderSync: boolean) {
  return !liveProviderSync;
}

