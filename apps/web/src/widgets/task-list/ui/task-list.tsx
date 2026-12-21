import {
  Avatar,
  EmptyState,
  IdLabel,
  Inline,
  ListRowTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TablePlaceholder,
  TableRow,
  TagList,
  Text,
} from "@projectflare/ui";
import { useMemo } from "react";
import { DueDate, type TaskRow, taskNs, useTaskClassifier, useTasks, useTaskStatuses } from "@/entities/task";
import { PrioritySelect } from "@/features/change-task-priority";
import { DoneCheckbox, isDoneStatus, StatusSelect } from "@/features/change-task-status";
import { useAppTranslation } from "@/shared/i18n";

/**
 * Tasks as table rows: a checkbox to tick each off, its key and title, who, state, priority, due date and tags.
 * Children are indented under their parent; the "done/total" count after a parent's title folds them.
 */
export function TaskList(props: {
  projectId: string | null;
  tasks: TaskRow[];
  /** Parents whose children are shown; null when every row is shown and no toggles are needed. */
  expanded?: ReadonlySet<string> | null;
  onToggle?(id: string): void;
  selectedTaskId?: string | null;
  onOpenTask(id: string): void;
}) {
  const { t } = useAppTranslation(taskNs);
  const statuses = useTaskStatuses(props.projectId);
  const { tasks: allTasks } = useTasks(props.projectId);
  const { dueState } = useTaskClassifier(props.projectId);
  // Every child counts toward its parent's "done/total", whatever the filters show.
  const subtasks = useMemo(() => {
    const counts = new Map<string, { done: number; total: number }>();
    for (const task of allTasks) {
      if (!task.parent_task_id) continue;
      const count = counts.get(task.parent_task_id) ?? { done: 0, total: 0 };
      count.total++;
      if (isDoneStatus(task, statuses)) count.done++;
      counts.set(task.parent_task_id, count);
    }
    return counts;
  }, [allTasks, statuses]);
  if (!props.tasks.length) return <EmptyState>{t("empty")}</EmptyState>;

  return (
    <Table label={t("tasks")} cards={true}>
      <TableHead>
        <TableHeaderCell>{t("field.title")}</TableHeaderCell>
        <TableHeaderCell width="lg" hideWhenNarrow="sm">
          {t("field.assignee")}
        </TableHeaderCell>
        <TableHeaderCell width="sm">{t("field.status")}</TableHeaderCell>
        <TableHeaderCell width="sm" hideWhenNarrow="sm">
          {t("field.priority")}
        </TableHeaderCell>
        <TableHeaderCell width="xs">{t("field.due")}</TableHeaderCell>
        <TableHeaderCell width="lg" hideWhenNarrow="md">
          {t("field.tags")}
        </TableHeaderCell>
      </TableHead>
      <TableBody>
        {props.tasks.map(({ task, depth, childCount = 0 }) => {
          const expanded = props.expanded?.has(task.id) ?? false;
          const selected = props.selectedTaskId === task.id;
          const count = subtasks.get(task.id);
          const countText = count ? `${count.done}/${count.total}` : String(childCount);
          return (
            <TableRow key={task.id} selected={selected}>
              <TableCell primary={true} accent={false}>
                <ListRowTitle
                  title={task.title}
                  depth={depth}
                  active={selected}
                  done={isDoneStatus(task, statuses)}
                  onClick={() => props.onOpenTask(task.id)}
                  leading={
                    <>
                      <DoneCheckbox task={task} />
                      {task.task_key && <IdLabel>{task.task_key}</IdLabel>}
                    </>
                  }
                  toggle={
                    childCount > 0 && props.expanded && props.onToggle
                      ? {
                          expanded,
                          text: countText,
                          label: expanded ? t("hideSubtasks") : t("showSubtasks", { count: childCount }),
                          onToggle: () => props.onToggle?.(task.id),
                        }
                      : undefined
                  }
                />
              </TableCell>
              <TableCell hideWhenNarrow="sm" card="fill" title={task.assignee_name || undefined}>
                {task.assignee_name ? (
                  <Inline gap="sm">
                    <Avatar name={task.assignee_name} size="sm" />
                    <Text size="xs" tone="muted" truncate={true}>
                      {task.assignee_name}
                    </Text>
                  </Inline>
                ) : (
                  <TablePlaceholder />
                )}
              </TableCell>
              <TableCell>
                <StatusSelect task={task} />
              </TableCell>
              <TableCell tight={true} hideWhenNarrow="sm" card="icon">
                <PrioritySelect task={task} />
              </TableCell>
              <TableCell>
                <DueDate value={task.due_on} state={dueState(task)} />
              </TableCell>
              <TableCell hideWhenNarrow="md" card={false} title={task.tags.join(", ") || undefined}>
                {task.tags.length ? <TagList items={task.tags} oneLine={true} /> : <TablePlaceholder />}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
