import {
  Avatar,
  Button,
  Checklist,
  ChecklistItem,
  IdLabel,
  Input,
  MiniProgress,
  Pill,
  Section,
  Stack,
  Text,
} from "@projectflare/ui";
import { Plus } from "lucide-react";
import { useState } from "react";
import { usePermissions } from "@/entities/project";
import {
  DueDate,
  taskNs,
  useSaveTask,
  useStatusLabel,
  useTaskClassifier,
  useTasks,
  useTaskStatuses,
  useUpdateTask,
} from "@/entities/task";
import { doneToggle, isDoneStatus } from "@/features/change-task-status";
import type { Task } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { notify } from "@/shared/lib";
import { taskDetailNs } from "../i18n";

/** How deep subtasks may go: a task, its subtasks and theirs (the server refuses a fourth level). */
const depthLimit = 3;

/**
 * A task's children as a checklist: ticking one moves it into a done status (and back). Editors add a subtask by
 * typing its title; Enter saves it and leaves the field open for the next one, Escape closes it.
 */
export function TaskSubtasks({ task, onOpenTask }: { task: Task; onOpenTask(id: string): void }) {
  const { t } = useAppTranslation(taskDetailNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { tasks } = useTasks(task.project_id);
  const statuses = useTaskStatuses(task.project_id);
  const updateTask = useUpdateTask(task.project_id);
  const saveTask = useSaveTask(task.project_id);
  const { canEdit } = usePermissions(task.project_id);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const children = tasks.filter((candidate) => candidate.parent_task_id === task.id);
  const done = children.filter((child) => isDoneStatus(child, statuses)).length;
  const firstOpen = statuses.find((status) => !status.is_done && !status.is_archived);
  const statusLabel = useStatusLabel();
  const { dueState } = useTaskClassifier(task.project_id);
  // This task's level: 1 at the top, 2 for a subtask, 3 for a subtask's subtask (which can have none).
  let depth = 1;
  for (let id = task.parent_task_id; id && depth <= depthLimit; depth += 1)
    id = tasks.find((candidate) => candidate.id === id)?.parent_task_id ?? null;
  const canNest = depth < depthLimit;

  const add = () => {
    const value = title.trim();
    if (!value) return;
    setTitle("");
    saveTask.mutate(
      {
        taskId: null,
        values: { title: value, parentTaskId: task.id, ...(firstOpen ? { status: firstOpen.id } : {}) },
      },
      {
        onError: (error) => {
          setTitle(value);
          notify.error(error);
        },
      },
    );
  };

  return (
    <Section
      title={taskT("subtasks")}
      meta={children.length > 0 && <Text size="xs" tone="muted" numeric={true}>{`${done} / ${children.length}`}</Text>}
    >
      <Stack gap="xs">
        {children.length > 0 && (
          <MiniProgress
            value={(done / children.length) * 100}
            label={t("subtasksDone", { done, total: children.length })}
          />
        )}
        {children.length ? (
          <Checklist label={taskT("subtasks")}>
            {children.map((child) => {
              const checked = isDoneStatus(child, statuses);
              const status = statuses.find((candidate) => candidate.id === child.status);
              return (
                <ChecklistItem
                  key={child.id}
                  title={child.title}
                  checked={checked}
                  disabled={!canEdit}
                  checkLabel={child.title}
                  onOpen={() => onOpenTask(child.id)}
                  eyebrow={child.task_key ? <IdLabel>{child.task_key}</IdLabel> : undefined}
                  trailing={
                    <>
                      {!checked && status && <Pill color={status.color}>{statusLabel(status)}</Pill>}
                      {child.due_on && !checked && <DueDate value={child.due_on} state={dueState(child)} />}
                      {child.assignee_name && <Avatar name={child.assignee_name} size="sm" />}
                    </>
                  }
                  onCheckedChange={(next) => {
                    const patch = doneToggle(child, statuses, next);
                    if (patch) updateTask.mutate({ task: child, patch });
                  }}
                />
              );
            })}
          </Checklist>
        ) : (
          <Text size="sm" tone="muted">
            {t("noSubtasks")}
          </Text>
        )}
        {canEdit && !canNest && (
          <Text size="sm" tone="muted">
            {t("subtaskLimit")}
          </Text>
        )}
        {canEdit &&
          canNest &&
          (adding ? (
            <Input
              // Opened on purpose by the button just pressed, so focus follows.
              // oxlint-disable-next-line jsx-a11y/no-autofocus
              autoFocus={true}
              aria-label={t("subtaskTitle")}
              placeholder={t("subtaskTitle")}
              value={title}
              onChange={(event) => setTitle(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Enter") {
                  event.preventDefault();
                  add();
                } else if (event.key === "Escape") {
                  // Closes the field, not the panel around it.
                  event.preventDefault();
                  setAdding(false);
                  setTitle("");
                }
              }}
              onBlur={() => {
                if (!title.trim()) setAdding(false);
              }}
            />
          ) : (
            <div>
              <Button variant="ghost" size="sm" icon={<Plus />} onClick={() => setAdding(true)}>
                {t("addSubtask")}
              </Button>
            </div>
          ))}
      </Stack>
    </Section>
  );
}
