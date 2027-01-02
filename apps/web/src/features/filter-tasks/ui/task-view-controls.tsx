import { FilterSelect, type FilterSelectProps } from "@projectflare/ui";
import { ArrowUpDown, Rows3 } from "lucide-react";
import { dueSoonDays, type TaskFilter, taskFilters, taskNs } from "@/entities/task";
import type { Task } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { filterTasksNs } from "../i18n";
import {
  assigneeChoices,
  categoryChoices,
  type FilterChoice,
  milestoneChoices,
  type TaskGrouping,
  type TaskSort,
  taskGroupings,
  taskSorts,
} from "../model/task-view";

/** A chip in the toolbar, or a full-width field in the filter dialog. */
type FilterVariant = FilterSelectProps["variant"];

/** Which tasks by state (all, open, due soon…), with how many each has. */
export function TaskStatusFilter(props: {
  value: TaskFilter;
  /** null while the tasks load: the labels alone, never a count of zero that is not true. */
  counts: Record<TaskFilter, number> | null;
  onChange(filter: TaskFilter): void;
  variant?: FilterVariant;
}) {
  const { t } = useAppTranslation(filterTasksNs);
  const { t: taskT } = useAppTranslation(taskNs);
  return (
    <FilterSelect
      variant={props.variant}
      label={t("status")}
      value={props.value}
      onChange={(event) => props.onChange(event.currentTarget.value as TaskFilter)}
    >
      {taskFilters.map((filter) => (
        <option
          key={filter}
          value={filter}
          title={filter === "dueSoon" ? taskT("dueSoonHint", { days: dueSoonDays }) : undefined}
        >
          {props.counts
            ? t("withCount", { label: taskT(`filter.${filter}`), count: props.counts[filter] })
            : taskT(`filter.${filter}`)}
        </option>
      ))}
    </FilterSelect>
  );
}

/** A filter's choices as the options of a select. */
const options = (choices: FilterChoice[]) =>
  choices.map((choice) => (
    <option key={choice.value} value={choice.value}>
      {choice.label}
    </option>
  ));

type ChoiceFilterProps = { tasks: Task[]; value: string; onChange(value: string): void; variant?: FilterVariant };

/** Whose tasks: anyone's, mine, unassigned, or one person's (of those the tasks are assigned to). */
export function AssigneeFilter(props: ChoiceFilterProps) {
  const { t } = useAppTranslation(filterTasksNs);
  const choices = assigneeChoices(props.tasks, props.value, {
    all: t("assigneeAll"),
    me: t("assigneeMe"),
    none: t("assigneeNone"),
  });
  return (
    <FilterSelect
      variant={props.variant}
      label={t("assignee")}
      value={props.value}
      onChange={(event) => props.onChange(event.currentTarget.value)}
    >
      {options(choices)}
    </FilterSelect>
  );
}

/**
 * Which milestone's tasks: all, those in none, or one milestone's (of those the tasks are in). Left out where no
 * task has a milestone, unless a link chose one.
 */
export function MilestoneFilter(props: ChoiceFilterProps) {
  const { t } = useAppTranslation(filterTasksNs);
  const choices = milestoneChoices(props.tasks, props.value, { all: t("milestoneAll"), none: t("milestoneNone") });
  if (!choices) return null;
  return (
    <FilterSelect
      variant={props.variant}
      label={t("milestone")}
      value={props.value}
      onChange={(event) => props.onChange(event.currentTarget.value)}
    >
      {options(choices)}
    </FilterSelect>
  );
}

/**
 * Which category's tasks: all, those in none, or one category's (of those the tasks are in). Left out where no task
 * has a category, unless a link chose one.
 */
export function CategoryFilter(props: ChoiceFilterProps) {
  const { t } = useAppTranslation(filterTasksNs);
  const choices = categoryChoices(props.tasks, props.value, { all: t("categoryAll"), none: t("categoryNone") });
  if (!choices) return null;
  return (
    <FilterSelect
      variant={props.variant}
      label={t("category")}
      value={props.value}
      onChange={(event) => props.onChange(event.currentTarget.value)}
    >
      {options(choices)}
    </FilterSelect>
  );
}

export function TaskSortSelect(props: { value: TaskSort; onChange(value: TaskSort): void }) {
  const { t } = useAppTranslation(filterTasksNs);
  return (
    <FilterSelect
      variant="ghost"
      icon={<ArrowUpDown aria-hidden />}
      label={t("sort")}
      value={props.value}
      onChange={(event) => props.onChange(event.currentTarget.value as TaskSort)}
    >
      {taskSorts.map((sort) => (
        <option key={sort} value={sort}>
          {t(`sorts.${sort}`)}
        </option>
      ))}
    </FilterSelect>
  );
}

export function TaskGroupSelect(props: { value: TaskGrouping; onChange(value: TaskGrouping): void }) {
  const { t } = useAppTranslation(filterTasksNs);
  return (
    <FilterSelect
      variant="ghost"
      icon={<Rows3 aria-hidden />}
      label={t("group")}
      value={props.value}
      onChange={(event) => props.onChange(event.currentTarget.value as TaskGrouping)}
    >
      {taskGroupings.map((grouping) => (
        <option key={grouping} value={grouping}>
          {t(`groupings.${grouping}`)}
        </option>
      ))}
    </FilterSelect>
  );
}
