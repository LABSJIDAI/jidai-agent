/** @jsxImportSource react */
import { useState } from "react";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { t } from "@/i18n";
import { useShellConfig } from "@/react-app/shell/shell-config";
import { ActivityEmpty } from "./activity-empty";
import { ActivityNoMatches } from "./activity-status";

type ActivityFilter = "all" | "skill" | "plugin" | "connection";
const FILTERS: Array<{ value: ActivityFilter; label: string }> = [
  { value: "all", label: "activity.filter_all" },
  { value: "skill", label: "activity.filter_skills" },
  { value: "plugin", label: "activity.filter_plugins" },
  { value: "connection", label: "activity.filter_connections" },
];

function isFilter(value: unknown): value is ActivityFilter {
  return FILTERS.some((filter) => filter.value === value);
}

export function ActivityPage() {
  const { config } = useShellConfig();
  const [filter, setFilter] = useState<ActivityFilter>("all");
  if (!config.notifications) return null;

  return (
    <section data-activity-page aria-label={t("activity.title")} className="h-full min-h-0 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-198 flex-col gap-5 px-4 pb-12 pt-12 lg:pt-32">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-xl font-semibold tracking-tight">{t("activity.title")}</h1>
          <div className="max-w-full overflow-x-auto">
            <ToggleGroup value={[filter]} onValueChange={(values) => { if (isFilter(values[0])) setFilter(values[0]); }} variant="segmented" spacing={0.5} size="xs" aria-label={t("activity.filter")}>
              {FILTERS.map((option) => <ToggleGroupItem key={option.value} value={option.value}>{t(option.label)}</ToggleGroupItem>)}
            </ToggleGroup>
          </div>
        </div>
        <div className="flex flex-col gap-1">
          {filter === "all" ? <ActivityEmpty /> : <ActivityNoMatches kind={filter} onShowAll={() => setFilter("all")} />}
        </div>
      </div>
    </section>
  );
}
