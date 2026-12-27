/** @jsxImportSource react */
import { useState } from "react";

import type { JidaiServerClient } from "@/app/lib/jidai-server";
import { Calendar, Mail } from "@/brand/icons";
import { Button } from "@/components/ui/button";
import { t } from "@/i18n";
import { usePersonal } from "./use-personal";
import { AbilityList, AbilityRow } from "./ability-row";

const APPS = [{ app: "mail", icon: Mail }, { app: "calendar", icon: Calendar }] as const;

/** Mail and Calendar of this Mac. Connecting asks macOS at once, while the person is looking, and not in the middle of a task. */
export function MacApps({ client }: { client: JidaiServerClient | null }) {
  const { state, change } = usePersonal(client);
  const [asked, setAsked] = useState<"mail" | "calendar" | null>(null);
  if (!state?.mac) return null;
  return (
    <AbilityList title={t("abilities.this_mac")}>
      {APPS.map(({ app, icon }) => {
        const on = state[app];
        const busy = change.isPending && asked === app;
        return (
          <AbilityRow key={app} icon={icon} name={t(`abilities.${app}`)} text={t(on ? `abilities.${app}_on` : `abilities.${app}_off`)}
            trouble={change.isError && asked === app ? change.error.message : undefined}
            action={on
              ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setAsked(app); change.mutate({ disconnect: app }); }}>{t("abilities.disconnect")}</Button>
              : <Button size="sm" variant="outline" disabled={busy} onClick={() => { setAsked(app); change.mutate({ connect: app }); }}>{busy ? t("abilities.asking_mac") : t("abilities.connect")}</Button>} />
        );
      })}
    </AbilityList>
  );
}
