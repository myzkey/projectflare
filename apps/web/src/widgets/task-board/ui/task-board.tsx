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
import { usePermissions } from "@/entities/project";
import {
  DueDate,
  TaskChips,
  taskNs,
  useStatusLabel,
  useTaskClassifier,
  useTaskStatuses,
  useUpdateTask,
} from "@/entities/task";
import type { Task } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";

/** Tasks in a column per status; dragging a card to another column changes its status. */
export function TaskBoard(props: {
  projectId: string | null;
  tasks: Task[];
  selectedTaskId?: string | null;
  onOpenTask(id: string): void;
}) {
  const { t } = useAppTranslation(taskNs);
  const statuses = useTaskStatuses(props.projectId);
  const statusLabel = useStatusLabel();
  const { dueState } = useTaskClassifier(props.projectId);
  const updateTask = useUpdateTask(props.projectId);
  const { canEdit } = usePermissions(props.projectId);

  return (
    <Board>
      {statuses.map((status) => {
        const tasks = props.tasks.filter((task) => task.status === status.id);
        return (
          <BoardColumn
            key={status.id}
            title={statusLabel(status)}
            color={status.color}
            count={tasks.length}
            onDropItem={(id) => {
              if (!canEdit) return;
              const task = props.tasks.find((candidate) => candidate.id === id);
              if (!task || task.status === status.id) return;
              // The API completes a task moved into a done status; show that right away too.
              updateTask.mutate({
                task,
                patch: status.is_done ? { status: status.id, progress: 100 } : { status: status.id },
              });
            }}
          >
            {tasks.map((task) => (
              <BoardItem key={task.id} id={task.id} draggable={canEdit}>
                <Card density="compact" tone={props.selectedTaskId === task.id ? "selected" : "default"}>
                  <CardTitleButton onClick={() => props.onOpenTask(task.id)}>{task.title}</CardTitleButton>
                  <TaskChips task={task} hideAssignee={true} />
                  <Inline justify="between">
                    <Text size="xs" tone="muted" truncate={true}>
                      {task.assignee_name || "—"}
                    </Text>
                    <DueDate value={task.due_on} state={dueState(task)} />
                  </Inline>
                  <ProgressBar value={task.progress} width="full" />
                </Card>
              </BoardItem>
            ))}
            {!tasks.length && <EmptyState>{t("empty")}</EmptyState>}
          </BoardColumn>
        );
      })}
    </Board>
  );
}
