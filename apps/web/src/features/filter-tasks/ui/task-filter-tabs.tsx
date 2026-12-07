import { FilterTabs } from "@projectflare/ui";
import { type TaskFilter, taskFilters, taskNs } from "@/entities/task";
import { useAppTranslation } from "@/shared/i18n";

export function TaskFilterTabs(props: {
  value: TaskFilter;
  counts: Record<TaskFilter, number>;
  onChange(filter: TaskFilter): void;
}) {
  const { t } = useAppTranslation(taskNs);
  return (
    <FilterTabs
      label={t("tasks")}
      value={props.value}
      onChange={props.onChange}
      items={taskFilters.map((filter) => ({
        value: filter,
        label: t(`filter.${filter}`),
        count: props.counts[filter],
        alert: filter === "overdue" && props.counts.overdue > 0,
      }))}
    />
  );
}
