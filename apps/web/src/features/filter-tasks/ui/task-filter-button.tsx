import { Button, Dialog, FilterButton, Inline, Stack, TextButton } from "@projectflare/ui";
import { ListFilter } from "lucide-react";
import { useState } from "react";
import type { TaskFilter } from "@/entities/task";
import type { Task } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { filterTasksNs } from "../i18n";
import { AssigneeFilter, CategoryFilter, MilestoneFilter, TaskStatusFilter } from "./task-view-controls";

/**
 * The task filters behind one chip, for a toolbar too narrow for them side by side: it shows how many are on and
 * opens them in a dialog. Choices apply at once.
 */
export function TaskFilterButton(props: {
  filter: TaskFilter;
  /** The filter the list starts on: not counted as one chosen, and what "reset" goes back to. */
  defaultFilter?: TaskFilter;
  counts: Record<TaskFilter, number> | null;
  onFilterChange(filter: TaskFilter): void;
  tasks: Task[];
  assignee: string;
  onAssigneeChange(assignee: string): void;
  milestone: string;
  onMilestoneChange(milestone: string): void;
  category: string;
  onCategoryChange(category: string): void;
  /** How many tasks the current choices show, for the dialog's button. */
  resultCount: number;
}) {
  const { t } = useAppTranslation(filterTasksNs);
  const [open, setOpen] = useState(false);
  const defaultFilter = props.defaultFilter ?? "all";
  const active =
    Number(props.filter !== defaultFilter) +
    Number(props.assignee !== "all") +
    Number(props.milestone !== "all") +
    Number(props.category !== "all");

  return (
    <>
      <FilterButton
        label={t("filter")}
        icon={<ListFilter aria-hidden />}
        count={active}
        onClick={() => setOpen(true)}
      />
      <Dialog open={open} onClose={() => setOpen(false)} title={t("filter")} closeLabel={t("close")}>
        <Stack gap="md">
          <Stack gap="sm">
            <TaskStatusFilter
              variant="field"
              value={props.filter}
              counts={props.counts}
              onChange={props.onFilterChange}
            />
            <AssigneeFilter
              variant="field"
              tasks={props.tasks}
              value={props.assignee}
              onChange={props.onAssigneeChange}
            />
            <MilestoneFilter
              variant="field"
              tasks={props.tasks}
              value={props.milestone}
              onChange={props.onMilestoneChange}
            />
            <CategoryFilter
              variant="field"
              tasks={props.tasks}
              value={props.category}
              onChange={props.onCategoryChange}
            />
          </Stack>
          <Inline justify="between">
            {active > 0 ? (
              <TextButton
                onClick={() => {
                  props.onFilterChange(defaultFilter);
                  props.onAssigneeChange("all");
                  props.onMilestoneChange("all");
                  props.onCategoryChange("all");
                }}
              >
                {t("reset")}
              </TextButton>
            ) : (
              <span />
            )}
            <Button onClick={() => setOpen(false)}>{t("showResults", { count: props.resultCount })}</Button>
          </Inline>
        </Stack>
      </Dialog>
    </>
  );
}
