import {
  Board,
  BoardCard,
  BoardCardMeta,
  BoardCardPerson,
  BoardColumn,
  ActionList,
  ActionRow,
  BoardItem,
  EmptyState,
  IconButton,
  IdLabel,
  MiniProgress,
  PriorityBars,
  Sheet,
  ShowOn,
  Swatch,
  TabBar,
  TabItem,
  TagList,
} from "@projectflare/ui";
import { CalendarDays, Ellipsis, ListTree } from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePermissions } from "@/entities/project";
import {
  DueDate,
  priorities,
  statusChange,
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
import { taskBoardNs } from "../i18n";
import { boardColumnPageSize, groupByColumn, visibleColumnItems } from "../model/board-columns";

/**
 * Tasks in a column per status; dragging a card to another column changes its status.
 * Editors can add a task from a column, which opens the new-task page with that status chosen.
 * Phones show one column at a time, chosen in tabs; on touch screens (phones and tablets), where cards cannot be
 * dragged, each card's "…" button moves it to another status instead.
 * A column shows its first 50 cards and a "show more" button for the next 50 (its count is still the whole column);
 * the open card and the cards moved here stay shown wherever they fall.
 */
export function TaskBoard(props: {
  projectId: string | null;
  tasks: Task[];
  selectedTaskId?: string | null;
  onOpenTask(id: string): void;
}) {
  const { t } = useAppTranslation(taskNs);
  const { t: editT } = useAppTranslation(editTaskNs);
  const { t: boardT } = useAppTranslation(taskBoardNs);
  const [shownStatus, setShownStatus] = useState<string | null>(null);
  const [moving, setMoving] = useState<Task | null>(null);
  // Cards shown per column, by status, when more than the first page; and the cards moved in this visit.
  const [limits, setLimits] = useState<Record<string, number>>({});
  const [moved, setMoved] = useState<ReadonlySet<string>>(() => new Set());
  const statuses = useTaskStatuses(props.projectId);
  const statusLabel = useStatusLabel();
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
  const columns = useMemo(
    () =>
      groupByColumn(
        props.tasks,
        statuses.map((status) => status.id),
        (task) => task.status,
      ),
    [props.tasks, statuses],
  );
  const keep = useMemo(
    () => (props.selectedTaskId ? new Set([...moved, props.selectedTaskId]) : moved),
    [moved, props.selectedTaskId],
  );

  // Phones: the chosen column, or the first.
  const current = statuses.find((status) => status.id === shownStatus)?.id ?? statuses[0]?.id;
  const move = (task: Task, statusId: string) => {
    const status = statuses.find((candidate) => candidate.id === statusId);
    if (!canEdit || !status || task.status === status.id) return;
    setMoved((ids) => new Set(ids).add(task.id));
    updateTask.mutate({ task, patch: statusChange(task, status.id, statuses) });
  };
  // Cards are redrawn only when their own task changes, so the callbacks they get stay the same.
  const openTask = useRef(props.onOpenTask);
  useEffect(() => {
    openTask.current = props.onOpenTask;
  });
  const onOpen = useCallback((id: string) => openTask.current(id), []);

  return (
    <>
      <ShowOn on={["phone"]}>
        <TabBar>
          {statuses.map((status) => (
            <TabItem key={status.id} active={status.id === current} onClick={() => setShownStatus(status.id)}>
              {`${statusLabel(status)} ${columns.get(status.id)?.length ?? 0}`}
            </TabItem>
          ))}
        </TabBar>
      </ShowOn>
      <Board>
        {statuses.map((status) => {
          const tasks = columns.get(status.id) ?? [];
          const limit = limits[status.id] ?? boardColumnPageSize;
          const { shown, hidden } = visibleColumnItems(tasks, limit, keep);
          return (
            <BoardColumn
              key={status.id}
              current={status.id === current}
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
                const task = props.tasks.find((candidate) => candidate.id === id);
                if (task) move(task, status.id);
              }}
              onShowMore={
                hidden > 0
                  ? () => setLimits((current) => ({ ...current, [status.id]: limit + boardColumnPageSize }))
                  : undefined
              }
              showMoreLabel={boardT("showMore", { remaining: hidden })}
            >
              {shown.map((task) => {
                const count = subtasks.get(task.id);
                return (
                  <TaskBoardCard
                    key={task.id}
                    task={task}
                    projectId={props.projectId}
                    color={status.color}
                    done={Boolean(status.is_done)}
                    subtasksDone={count?.done}
                    subtasksTotal={count?.total}
                    selected={props.selectedTaskId === task.id}
                    canEdit={canEdit}
                    onOpen={onOpen}
                    onMove={setMoving}
                  />
                );
              })}
              {!tasks.length && <EmptyState>{t("empty")}</EmptyState>}
            </BoardColumn>
          );
        })}
      </Board>
      <Sheet
        open={moving !== null}
        onClose={() => setMoving(null)}
        title={moving ? boardT("moveTask", { title: moving.title }) : ""}
        closeLabel={boardT("close")}
      >
        {moving && (
          <ActionList label={boardT("move")}>
            {statuses.map((status) => (
              <ActionRow
                key={status.id}
                icon={<Swatch color={status.color} />}
                label={statusLabel(status)}
                active={status.id === moving.status}
                onClick={() => {
                  move(moving, status.id);
                  setMoving(null);
                }}
              />
            ))}
          </ActionList>
        )}
      </Sheet>
    </>
  );
}

/** One card; it is redrawn only when its props change (typing a search keeps the cards still shown as they are). */
const TaskBoardCard = memo(function TaskBoardCard({
  task,
  projectId,
  color,
  done,
  subtasksDone,
  subtasksTotal,
  selected,
  canEdit,
  onOpen,
  onMove,
}: {
  task: Task;
  projectId: string | null;
  /** The column's status. */
  color: string;
  done: boolean;
  subtasksDone?: number;
  subtasksTotal?: number;
  selected: boolean;
  canEdit: boolean;
  onOpen(id: string): void;
  onMove(task: Task): void;
}) {
  const { t } = useAppTranslation(taskNs);
  const { t: boardT } = useAppTranslation(taskBoardNs);
  const { dueState } = useTaskClassifier(projectId);
  const priority = priorities.includes(task.priority) ? task.priority : "medium";
  const showProgress = !done && task.progress > 0;
  return (
    <BoardItem id={task.id} draggable={canEdit}>
      <BoardCard
        title={task.title}
        selected={selected}
        onOpen={() => onOpen(task.id)}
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
            {subtasksTotal !== undefined && (
              <BoardCardMeta icon={<ListTree aria-hidden />} label={t("subtasks")}>
                {`${subtasksDone ?? 0}/${subtasksTotal}`}
              </BoardCardMeta>
            )}
          </>
        }
        footerEnd={task.assignee_name ? <BoardCardPerson name={task.assignee_name} /> : undefined}
        menu={
          canEdit ? (
            <ShowOn on={["phone", "tablet"]} inline={true}>
              <IconButton
                variant="ghost"
                size="sm"
                label={boardT("moveTask", { title: task.title })}
                icon={<Ellipsis />}
                aria-haspopup="dialog"
                onClick={() => onMove(task)}
              />
            </ShowOn>
          ) : undefined
        }
      >
        {(task.tags.length > 0 || task.category_name) && (
          <TagList
            items={task.tags}
            category={task.category_name ? { name: task.category_name, color: task.category_color } : null}
          />
        )}
        {showProgress && (
          <MiniProgress value={task.progress} color={color} label={`${t("field.progress")} ${task.progress}%`} />
        )}
      </BoardCard>
    </BoardItem>
  );
});
