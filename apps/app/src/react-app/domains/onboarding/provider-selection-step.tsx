/** @jsxImportSource react */
import type { Ref } from "react";

import { GeckoField } from "@/brand/gecko-field";
import { Page, PageTitlebarRegion } from "@/components/page";
import { Button } from "@/components/ui/button";
import { t } from "../../../i18n";

type ProviderSelectionStepProps = {
  ref?: Ref<HTMLDivElement>;
  onConnect: () => void;
  onSkip: () => void;
};

/** The second and last step of a first start: whose model does the thinking. */
export function ProviderSelectionStep({ ref, onConnect, onSkip }: ProviderSelectionStepProps) {
  return (
    <Page ref={ref} className="fixed inset-0 z-20 min-h-dvh bg-background">
      <PageTitlebarRegion />
      <GeckoField />
      <div className="relative z-10 flex min-h-dvh items-center px-8 py-16 sm:px-16">
        <div className="w-full max-w-[460px]" data-keep-off>
          <h1 className="text-[32px] font-semibold leading-[40px] tracking-[-0.03em] text-foreground">
            {t("welcome.model_title")}
          </h1>
          <p className="mt-3 text-[15px] leading-[24px] text-muted-foreground">
            {t("welcome.model_subtitle")}
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Button type="button" size="lg" onClick={onConnect} data-testid="onboarding-connect-model">
              {t("welcome.model_connect")}
            </Button>
            <Button type="button" size="lg" variant="ghost" onClick={onSkip} data-testid="onboarding-skip-model">
              {t("welcome.model_later")}
            </Button>
          </div>
        </div>
      </div>
    </Page>
  );
}
