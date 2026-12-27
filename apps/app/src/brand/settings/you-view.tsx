/** @jsxImportSource react */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { getOpenAtLogin, setOpenAtLogin } from "@/app/lib/desktop";
import type { JidaiServerClient } from "@/app/lib/jidai-server";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { t } from "@/i18n";
import { SettingRow } from "./row";
import { usePersonal } from "./use-personal";

function OpenAtLogin() {
  const queries = useQueryClient();
  const state = useQuery({ queryKey: ["open-at-login"], queryFn: getOpenAtLogin, refetchOnWindowFocus: true });
  const change = useMutation({ mutationFn: setOpenAtLogin, onSuccess: (next) => queries.setQueryData(["open-at-login"], next) });
  if (!state.data?.possible) return null;
  return (
    <SettingRow title={t("you.login_title")} action={<Switch aria-label={t("you.login_title")} checked={state.data.on} disabled={change.isPending} onCheckedChange={(on) => change.mutate(on)} />}>
      {t("you.login_text")}
    </SettingRow>
  );
}

/** The person: what Jidai knows about them, whether it is there from the start of the day, and where to turn when something is wrong. */
export function YouView({ client, onReportIssue }: { client: JidaiServerClient | null; onReportIssue: () => void }) {
  const { state, failed, change } = usePersonal(client);
  const [text, setText] = useState<string | null>(null);
  const kept = state?.about ?? "";
  // The agent may write a line while the page is open. What the person is changing themselves stays as it is.
  useEffect(() => { if (text !== null && text === kept) setText(null); }, [kept, text]);
  const changed = text !== null && text !== kept;
  return (
    <div className="flex flex-col gap-10">
      <SettingRow title={t("you.about_title")} below={
        <div className="flex flex-col items-start gap-2.5">
          <Textarea aria-label={t("you.about_title")} disabled={!state} value={text ?? kept} placeholder={t("you.about_placeholder")} onChange={(event) => setText(event.target.value)}
            className="min-h-40 rounded-[13px] bg-[var(--raised)] px-4 py-3.5 text-[15px] leading-[25px] shadow-none sm:text-[15px] md:text-[15px]" />
          {failed || change.isError ? <p role="alert" className="text-[14px] text-destructive">{t("you.not_kept")}</p> : null}
          {changed ? <div className="flex gap-2">
            <Button size="sm" disabled={change.isPending} onClick={() => change.mutate({ about: text ?? "" }, { onSuccess: () => setText(null) })}>{t("you.save")}</Button>
            <Button size="sm" variant="ghost" onClick={() => setText(null)}>{t("you.undo")}</Button>
          </div> : null}
        </div>
      }>
        {t("you.about_text")}
      </SettingRow>
      <SettingRow title={t("you.learn_title")} action={<Switch aria-label={t("you.learn_title")} checked={state?.learn ?? false} disabled={!state || change.isPending} onCheckedChange={(learn) => change.mutate({ learn })} />}>
        {t("you.learn_text")}
      </SettingRow>
      <OpenAtLogin />
      <SettingRow title={t("you.wrong_title")} action={<Button size="sm" variant="outline" onClick={onReportIssue}>{t("settings.report_issue")}</Button>}>
        {t("you.wrong_text")}
      </SettingRow>
    </div>
  );
}
