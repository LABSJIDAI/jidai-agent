/** @jsxImportSource react */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "@/brand/icons";

import type { JidaiAllowedForGood, JidaiServerClient } from "@/app/lib/jidai-server";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import type { SettingsWorkspaceState } from "../state/workspace-discovery";
import { LayoutSectionItem, LayoutSectionItemDescription, LayoutSectionItemHeader, LayoutSectionItemTitle } from "../settings-layout";

function what(item: JidaiAllowedForGood): string {
  if (item.action === "shell") return t("permissions.always_command");
  if (item.action === "external_directory") return t("permissions.always_folder");
  if (item.action === "webfetch") return t("permissions.always_site");
  return item.action.replace(/_/g, " ");
}

/** What somebody answered with "always". It holds until it is taken back here, so it has to be seen somewhere. */
export function AlwaysAllowedPanel({ client, workspaceId, workspaceState }: {
  client: JidaiServerClient | null;
  workspaceId: string | null;
  workspaceState: SettingsWorkspaceState;
}) {
  const queries = useQueryClient();
  const queryKey = ["always-allowed", client?.baseUrl, workspaceId];
  const list = useQuery({
    queryKey,
    enabled: workspaceState === "connected" && Boolean(client && workspaceId),
    refetchOnMount: "always",
    queryFn: () => client && workspaceId ? client.listAllowedForGood(workspaceId) : [],
  });
  const takeBack = useMutation({
    mutationFn: async (id: string) => { if (client && workspaceId) await client.forgetAllowedForGood(workspaceId, id); },
    onSettled: () => queries.invalidateQueries({ queryKey }),
  });
  return (
    <LayoutSectionItem data-testid="always-allowed">
      <LayoutSectionItemHeader>
        <LayoutSectionItemTitle>{t("permissions.always_title")}</LayoutSectionItemTitle>
        <LayoutSectionItemDescription>{t("permissions.always_description")}</LayoutSectionItemDescription>
      </LayoutSectionItemHeader>
      {list.isError || takeBack.isError ? <p role="alert" className="text-sm text-destructive">{t("permissions.always_error")}</p> : null}
      {list.data?.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {list.data.map((item) => (
            <li key={item.id} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="text-xs text-muted-foreground">{what(item)}</div>
                <code className="block truncate text-sm" title={item.resource}>{item.resource === "*" ? t(item.action === "read" ? "permissions.always_keys" : "permissions.always_everything") : item.resource}</code>
              </div>
              <Button variant="ghost" size="icon-sm" aria-label={t("permissions.always_take_back", { what: item.resource })}
                disabled={takeBack.isPending} onClick={() => takeBack.mutate(item.id)}>
                <X />
              </Button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted-foreground">{list.isPending && workspaceState !== "connected" ? "…" : t("permissions.always_none")}</p>}
    </LayoutSectionItem>
  );
}
