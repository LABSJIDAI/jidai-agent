import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type { JidaiPersonal, JidaiServerClient } from "@/app/lib/jidai-server";

export type PersonalChange = { about?: string; learn?: boolean } | { connect: "mail" | "calendar" } | { disconnect: "mail" | "calendar" };

/** What Jidai knows about the person, and whether it may look into Mail and Calendar of this Mac. */
export function usePersonal(client: JidaiServerClient | null | undefined) {
  const queries = useQueryClient();
  const queryKey = ["personal", client?.baseUrl];
  const state = useQuery({ queryKey, enabled: Boolean(client), refetchOnMount: "always", refetchOnWindowFocus: true, queryFn: () => client!.personal() });
  const change = useMutation({
    mutationFn: async (what: PersonalChange): Promise<JidaiPersonal> => {
      if (!client) throw new Error("Jidai isn't ready yet.");
      if ("connect" in what) return client.connectMacApp(what.connect);
      if ("disconnect" in what) return client.disconnectMacApp(what.disconnect);
      return client.changePersonal(what);
    },
    onSuccess: (next) => queries.setQueryData(queryKey, next),
  });
  return { state: state.data, failed: state.isError, change };
}
