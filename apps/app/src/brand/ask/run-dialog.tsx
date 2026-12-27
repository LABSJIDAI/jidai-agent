/** @jsxImportSource react */
import { useCallback, useEffect, useRef, useState } from "react";

import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { t } from "@/i18n";
import { Exact, Long } from "./ask-card";

/**
 * Asked before a command from an answer is run by its button. The end of a long line lies outside of the box it stands in, so the whole of it is
 * shown here, wrapped, with everything hidden in it.
 */
export function useRunQuestion() {
  const [command, setCommand] = useState<string | null>(null);
  const answer = useRef<((yes: boolean) => void) | null>(null);
  const settle = useCallback((yes: boolean) => {
    answer.current?.(yes);
    answer.current = null;
    setCommand(null);
  }, []);
  useEffect(() => () => answer.current?.(false), []);
  const ask = useCallback((next: string) => new Promise<boolean>((resolve) => {
    answer.current?.(false);
    answer.current = resolve;
    setCommand(next);
  }), []);
  const dialog = (
    <AlertDialog open={command !== null} onOpenChange={(open) => { if (!open) settle(false); }}>
      <AlertDialogContent data-run-question="">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("ask.run_command")}</AlertDialogTitle>
          <AlertDialogDescription>{t("ask.run_command_text")}</AlertDialogDescription>
        </AlertDialogHeader>
        {command === null ? null : <div className="flex min-w-0 flex-col gap-2"><Exact>{command}</Exact><Long>{command}</Long></div>}
        <AlertDialogFooter>
          <AlertDialogCancel>{t("session.deny")}</AlertDialogCancel>
          <AlertDialogAction onClick={() => settle(true)}>{t("ask.run_it")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return [ask, dialog] as const;
}
