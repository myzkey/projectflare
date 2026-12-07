import type { Locale, Messages, Task, TaskStatusDefinition } from "@projectflare/admin";
import { Board, BoardColumn, Card, CardTitleButton, EmptyState, Inline, ProgressBar, Text } from "@projectflare/ui";
import { statusLabel } from "@/shared/tasks/status-label";
import type { DueState } from "@/shared/tasks/task-filters";
import { DueDate } from "./due-date";
import { StatusSelect } from "./status-select";
import { TaskChips } from "./task-chips";

export function TaskBoard(props: {
  tasks: Task[];
  statuses: TaskStatusDefinition[];
  selectedTask: Task | null;
  dueState(task: Task): DueState;
  onSelectTask(id: string): void;
  onSaveTask(task: Task, patch: Partial<Task>): Promise<void>;
  messages: Messages;
  locale: Locale;
}) {
  return (
    <Board>
      {props.statuses.map((status) => {
        const tasks = props.tasks.filter((task) => task.status === status.id);
        return (
          <BoardColumn
            key={status.id}
            title={statusLabel(status, props.messages)}
            color={status.color}
            count={tasks.length}
          >
            {tasks.map((task) => (
              <Card key={task.id} density="compact" tone={props.selectedTask?.id === task.id ? "selected" : "default"}>
                <CardTitleButton onClick={() => props.onSelectTask(task.id)}>{task.title}</CardTitleButton>
                <TaskChips task={task} hideAssignee={true} />
                <Inline justify="between">
                  <Text size="xs" tone="muted" truncate={true}>
                    {task.assignee_name || "—"}
                  </Text>
                  <DueDate value={task.due_on} state={props.dueState(task)} locale={props.locale} />
                </Inline>
                <Inline justify="between" align="end">
                  <StatusSelect
                    task={task}
                    statuses={props.statuses}
                    onSaveTask={props.onSaveTask}
                    messages={props.messages}
                  />
                  <ProgressBar value={task.progress} />
                </Inline>
              </Card>
            ))}
            {!tasks.length && <EmptyState>{props.messages.overview.emptyStatus}</EmptyState>}
          </BoardColumn>
        );
      })}
    </Board>
  );
}
