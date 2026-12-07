import type { Messages } from "@projectflare/admin";
import { FilterTabs } from "@projectflare/ui";
import { type TaskFilter, taskFilters } from "@/shared/tasks/task-filters";

export function TaskFilterTabs(props: {
  value: TaskFilter;
  counts: Record<TaskFilter, number>;
  onChange(filter: TaskFilter): void;
  messages: Messages;
}) {
  const labels: Record<TaskFilter, string> = {
    all: props.messages.overview.filterAll,
    open: props.messages.metrics.open,
    review: props.messages.metrics.review,
    dueSoon: props.messages.overview.filterDueSoon,
    overdue: props.messages.metrics.overdue,
    done: props.messages.metrics.done,
  };

  return (
    <FilterTabs
      label={props.messages.overview.tasks}
      value={props.value}
      onChange={props.onChange}
      items={taskFilters.map((filter) => ({
        value: filter,
        label: labels[filter],
        count: props.counts[filter],
        alert: filter === "overdue" && props.counts.overdue > 0,
      }))}
    />
  );
}
