import type { Locale, Messages, Task, TaskStatusDefinition } from "@projectflare/admin";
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
import type { DueState } from "@/shared/tasks/task-filters";
import { DueDate } from "./due-date";
import { PrioritySelect } from "./priority-select";
import { StatusSelect } from "./status-select";
import { TaskChips } from "./task-chips";
import { statusColor, type TaskRow } from "./task-tree";

export function TaskList(props: {
  tasks: TaskRow[];
  /** Parents whose children are shown; null when every row is shown and no toggles are needed. */
  expanded?: ReadonlySet<string> | null;
  onToggle?(id: string): void;
  statuses: TaskStatusDefinition[];
  selectedTask: Task | null;
  dueState(task: Task): DueState;
  onSelectTask(id: string): void;
  onSaveTask(task: Task, patch: Partial<Task>): Promise<void>;
  messages: Messages;
  locale: Locale;
}) {
  if (!props.tasks.length) return <EmptyState>{props.messages.overview.emptyStatus}</EmptyState>;

  return (
    <Table label={props.messages.overview.tasks}>
      <TableHead>
        <TableHeaderCell primary={true}>{props.messages.overview.columnTitle}</TableHeaderCell>
        <TableHeaderCell width="sm">{props.messages.overview.columnStatus}</TableHeaderCell>
        <TableHeaderCell width="xs" hideWhenNarrow="sm">
          {props.messages.overview.columnPriority}
        </TableHeaderCell>
        <TableHeaderCell width="md" hideWhenNarrow="sm">
          {props.messages.overview.assignee}
        </TableHeaderCell>
        <TableHeaderCell width="xs" hideWhenNarrow="md">
          {props.messages.overview.columnProgress}
        </TableHeaderCell>
        <TableHeaderCell width="xs">{props.messages.overview.columnDue}</TableHeaderCell>
      </TableHead>
      <TableBody>
        {props.tasks.map(({ task, depth, childCount = 0 }) => {
          const expanded = props.expanded?.has(task.id) ?? false;
          const selected = props.selectedTask?.id === task.id;
          return (
            <TableRow key={task.id} selected={selected} accentColor={statusColor(task, props.statuses)}>
              <TableCell primary={true}>
                <RowTitle
                  title={task.title}
                  depth={depth}
                  active={selected}
                  onClick={() => props.onSelectTask(task.id)}
                  toggle={
                    childCount > 0 && props.expanded && props.onToggle
                      ? {
                          expanded,
                          count: childCount,
                          label: props.messages.overview.toggleSubtasks(childCount, expanded),
                          onToggle: () => props.onToggle?.(task.id),
                        }
                      : undefined
                  }
                >
                  <TaskChips task={task} hideAssignee={true} />
                </RowTitle>
              </TableCell>
              <TableCell>
                <StatusSelect
                  task={task}
                  statuses={props.statuses}
                  onSaveTask={props.onSaveTask}
                  messages={props.messages}
                />
              </TableCell>
              <TableCell tight={true} hideWhenNarrow="sm">
                <PrioritySelect task={task} onSaveTask={props.onSaveTask} messages={props.messages} />
              </TableCell>
              <TableCell hideWhenNarrow="sm">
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
                <DueDate value={task.due_on} state={props.dueState(task)} locale={props.locale} />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
