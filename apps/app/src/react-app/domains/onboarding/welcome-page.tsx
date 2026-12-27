/** @jsxImportSource react */
import { useEffect, type Ref } from "react";

import { t } from "../../../i18n";
import { useBootState } from "../../shell/boot-state";
import { GeckoField } from "@/brand/gecko-field";
import { Wordmark } from "@/brand/wordmark";
import {
  Page,
  PageTitlebarRegion,
} from "@/components/page";
import { Button } from "@/components/ui/button";
import { ScrollArea, ScrollAreaViewport } from "@/components/ui/scroll-area";

type WelcomePageProps = {
  ref?: Ref<HTMLDivElement>;
  onGetStarted: () => void;
  getStartedLabel?: string;
  busy?: boolean;
  error?: string | null;
  manualFolder?: string;
  onManualFolderChange?: (value: string) => void;
  onUseManualFolder?: () => void;
  showManualFolder?: boolean;
};

export function WelcomePage({
  ref,
  onGetStarted,
  getStartedLabel,
  busy,
  error,
  manualFolder,
  onManualFolderChange,
  onUseManualFolder,
  showManualFolder,
}: WelcomePageProps) {
  const { markRouteReady } = useBootState();

  useEffect(() => {
    markRouteReady();
  }, [markRouteReady]);

  return (
    <Page ref={ref} className="min-h-dvh">
      <PageTitlebarRegion />

      <GeckoField />

      <ScrollArea className="relative z-10">
        <ScrollAreaViewport>
          <div className="relative flex min-h-dvh items-center px-8 py-16 sm:px-16">
            <div className="relative z-10 w-full max-w-[460px]" data-keep-off>
              <Wordmark className="h-8" />

              <h1 className="mt-10 text-[32px] font-semibold leading-[40px] tracking-[-0.03em] text-foreground">
                {t("welcome.title")}
              </h1>
              <p className="mt-3 text-[15px] leading-[24px] text-muted-foreground">
                {t("welcome.subtitle")}
              </p>

              <div className="mt-9 flex flex-col items-start gap-4">
                <Button
                  type="button"
                  size="lg"
                  onClick={onGetStarted}
                  disabled={busy}
                  data-testid="welcome-use-without-cloud"
                >
                  {busy
                    ? t("welcome.creating_workspace")
                    : (getStartedLabel || t("welcome.choose_folder"))}
                </Button>
                <p className="text-[13px] leading-[20px] text-muted-foreground">
                  {t("welcome.choose_folder_hint")}
                </p>

                {error ? (
                  <p className="text-xs text-destructive">{error}</p>
                ) : null}

                {showManualFolder ? (
                  <div className="rounded-xl border border-dashed border-border p-3">
                    <label className="grid gap-2 text-xs font-medium text-muted-foreground">
                      Daytona folder path
                      <input
                        className="h-9 rounded-md border border-input bg-background px-3 text-sm font-normal text-foreground outline-none focus:border-ring"
                        value={manualFolder ?? ""}
                        onChange={(event) => onManualFolderChange?.(event.target.value)}
                        placeholder="/workspace/my-project"
                      />
                    </label>
                    <Button
                      className="mt-2 w-full"
                      variant="outline"
                      onClick={onUseManualFolder}
                      disabled={busy || !manualFolder?.trim()}
                    >
                      Use this folder
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </ScrollAreaViewport>
      </ScrollArea>
    </Page>
  );
}
