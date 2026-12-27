import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import type { JidaiServerClient } from "@/app/lib/jidai-server";
import { isEngineV2BaseUrl } from "@/app/lib/engine-v2-adapter";
import { liveProviderSyncStatusQueryKey, usesLiveProviderSync } from "./live-provider-sync";

export function useLiveProviderSync(client: JidaiServerClient | null, baseUrl: string) {
  const v2 = isEngineV2BaseUrl(baseUrl);
  const status = useQuery({
    queryKey: liveProviderSyncStatusQueryKey(baseUrl),
    queryFn: () => client?.getEngineV2PreviewStatus() ?? null,
    enabled: Boolean(client && v2),
    staleTime: 30_000,
    retry: false,
  });
  const { refetch } = status;
  useEffect(() => {
    if (client && v2) void refetch();
  }, [client, refetch, v2]);
  return usesLiveProviderSync({ baseUrl, status: status.data });
}
