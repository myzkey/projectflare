import type { Locale, Messages, Task, TaskStatusDefinition } from "@projectflare/admin";
import {
  Board,
  BoardColumn,
  BoardItem,
  Card,
  CardTitleButton,
  EmptyState,
  Inline,
  ProgressBar,
  Text,
} from "@projectflare/ui";
import { statusLabel } from "@/shared/tasks/status-label";
import type { DueState } from "@/shared/tasks/task-filters";
import { DueDate } from "./due-date";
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
            onDropItem={(id) => {
              const task = props.tasks.find((candidate) => candidate.id === id);
              if (!task || task.status === status.id) return;
              // The API completes a task moved into a done status; show that right away too.
              void props.onSaveTask(
                task,
                status.is_done ? { status: status.id, progress: 100 } : { status: status.id },
              );
            }}
          >
            {tasks.map((task) => (
              <BoardItem key={task.id} id={task.id}>
                <Card density="compact" tone={props.selectedTask?.id === task.id ? "selected" : "default"}>
                  <CardTitleButton onClick={() => props.onSelectTask(task.id)}>{task.title}</CardTitleButton>
                  <TaskChips task={task} hideAssignee={true} />
                  <Inline justify="between">
                    <Text size="xs" tone="muted" truncate={true}>
                      {task.assignee_name || "—"}
                    </Text>
                    <DueDate value={task.due_on} state={props.dueState(task)} locale={props.locale} />
                  </Inline>
                  <ProgressBar value={task.progress} width="full" />
                </Card>
              </BoardItem>
            ))}
            {!tasks.length && <EmptyState>{props.messages.overview.emptyStatus}</EmptyState>}
          </BoardColumn>
        );
      })}
    </Board>
  );
}
