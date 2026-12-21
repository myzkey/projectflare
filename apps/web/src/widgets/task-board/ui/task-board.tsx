import {
  Board,
  BoardCard,
  BoardCardMeta,
  BoardCardPerson,
  BoardColumn,
  BoardItem,
  EmptyState,
  IdLabel,
  MiniProgress,
  PriorityBars,
  TagList,
} from "@projectflare/ui";
import { CalendarDays, ListTree } from "lucide-react";
import { useMemo } from "react";
import { usePermissions } from "@/entities/project";
import {
  DueDate,
  priorities,
  taskNs,
  useStatusLabel,
  useTaskClassifier,
  useTasks,
  useTaskStatuses,
  useUpdateTask,
} from "@/entities/task";
import { editTaskNs } from "@/features/edit-task";
import { isDoneStatus } from "@/features/change-task-status";
import type { Task } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { navigate } from "@/shared/routing";

/**
 * Tasks in a column per status; dragging a card to another column changes its status.
 * Editors can add a task from a column, which opens the new-task page with that status chosen.
 */
export function TaskBoard(props: {
  projectId: string | null;
  tasks: Task[];
  selectedTaskId?: string | null;
  onOpenTask(id: string): void;
}) {
  const { t } = useAppTranslation(taskNs);
  const { t: editT } = useAppTranslation(editTaskNs);
  const statuses = useTaskStatuses(props.projectId);
  const statusLabel = useStatusLabel();
  const { dueState } = useTaskClassifier(props.projectId);
  const updateTask = useUpdateTask(props.projectId);
  const { canEdit } = usePermissions(props.projectId);
  const { tasks: allTasks } = useTasks(props.projectId);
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
            addLabel={editT("create")}
            onAdd={
              canEdit
                ? () =>
                    navigate(
                      { view: "newTask", projectId: props.projectId, taskId: null },
                      { search: `?status=${encodeURIComponent(status.id)}` },
                    )
                : undefined
            }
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
            {tasks.map((task) => {
              const priority = priorities.includes(task.priority) ? task.priority : "medium";
              const count = subtasks.get(task.id);
              const showProgress = !status.is_done && task.progress > 0;
              return (
                <BoardItem key={task.id} id={task.id} draggable={canEdit}>
                  <BoardCard
                    title={task.title}
                    selected={props.selectedTaskId === task.id}
                    onOpen={() => props.onOpenTask(task.id)}
                    eyebrow={task.task_key ? <IdLabel>{task.task_key}</IdLabel> : undefined}
                    corner={
                      <span title={`${t("field.priority")}: ${t(`priority.${priority}`)}`}>
                        <PriorityBars level={priority} />
                      </span>
                    }
                    footer={
                      <>
                        {task.due_on && (
                          <BoardCardMeta icon={<CalendarDays aria-hidden />}>
                            <DueDate value={task.due_on} state={dueState(task)} />
                          </BoardCardMeta>
                        )}
                        {count && (
                          <BoardCardMeta icon={<ListTree aria-hidden />} label={t("subtasks")}>
                            {`${count.done}/${count.total}`}
                          </BoardCardMeta>
                        )}
                      </>
                    }
                    footerEnd={task.assignee_name ? <BoardCardPerson name={task.assignee_name} /> : undefined}
                  >
                    {task.tags.length > 0 && <TagList items={task.tags} />}
                    {showProgress && (
                      <MiniProgress
                        value={task.progress}
                        color={status.color}
                        label={`${t("field.progress")} ${task.progress}%`}
                      />
                    )}
                  </BoardCard>
                </BoardItem>
              );
            })}
            {!tasks.length && <EmptyState>{t("empty")}</EmptyState>}
          </BoardColumn>
        );
      })}
    </Board>
  );
}
