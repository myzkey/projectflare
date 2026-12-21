import {
  EmptyState,
  ProgressBar,
  RowTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TablePlaceholder,
  TableRow,
  Text,
} from "@projectflare/ui";
import {
  DueDate,
  statusColor,
  TaskChips,
  type TaskRow,
  taskNs,
  useTaskClassifier,
  useTaskStatuses,
} from "@/entities/task";
import { PrioritySelect } from "@/features/change-task-priority";
import { StatusSelect } from "@/features/change-task-status";
import { useAppTranslation } from "@/shared/i18n";

/** Tasks as table rows; children are indented under their parent and can be folded. */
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
  const { dueState } = useTaskClassifier(props.projectId);
  if (!props.tasks.length) return <EmptyState>{t("empty")}</EmptyState>;

  return (
    <Table label={t("tasks")}>
      <TableHead>
        <TableHeaderCell primary={true}>{t("field.title")}</TableHeaderCell>
        <TableHeaderCell width="sm">{t("field.status")}</TableHeaderCell>
        <TableHeaderCell width="xs" hideWhenNarrow="sm">
          {t("field.priority")}
        </TableHeaderCell>
        <TableHeaderCell width="md" hideWhenNarrow="sm">
          {t("field.assignee")}
        </TableHeaderCell>
        <TableHeaderCell width="xs" hideWhenNarrow="md">
          {t("field.progress")}
        </TableHeaderCell>
        <TableHeaderCell width="xs">{t("field.due")}</TableHeaderCell>
      </TableHead>
      <TableBody>
        {props.tasks.map(({ task, depth, childCount = 0 }) => {
          const expanded = props.expanded?.has(task.id) ?? false;
          const selected = props.selectedTaskId === task.id;
          return (
            <TableRow key={task.id} selected={selected} accentColor={statusColor(task, statuses)}>
              <TableCell primary={true}>
                <RowTitle
                  title={task.title}
                  depth={depth}
                  active={selected}
                  onClick={() => props.onOpenTask(task.id)}
                  toggle={
                    childCount > 0 && props.expanded && props.onToggle
                      ? {
                          expanded,
                          count: childCount,
                          label: expanded ? t("hideSubtasks") : t("showSubtasks", { count: childCount }),
                          onToggle: () => props.onToggle?.(task.id),
                        }
                      : undefined
                  }
                >
                  <TaskChips task={task} hideAssignee={true} />
                </RowTitle>
              </TableCell>
              <TableCell>
                <StatusSelect task={task} />
              </TableCell>
              <TableCell tight={true} hideWhenNarrow="sm">
                <PrioritySelect task={task} />
              </TableCell>
              <TableCell hideWhenNarrow="sm" title={task.assignee_name || undefined}>
                {task.assignee_name ? (
                  <Text size="sm" tone="muted" truncate={true}>
                    {task.assignee_name}
                  </Text>
                ) : (
                  <TablePlaceholder />
                )}
              </TableCell>
              <TableCell hideWhenNarrow="md">
                <ProgressBar value={task.progress} />
              </TableCell>
              <TableCell>
                <DueDate value={task.due_on} state={dueState(task)} />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
