import { PillSelect } from "@projectflare/ui";
import { usePermissions } from "@/entities/project";
import { statusColor, taskNs, useStatusLabel, useTaskStatuses, useUpdateTask } from "@/entities/task";
import type { Task, TaskStatus } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";

/** Changes a task's status in place. */
export function StatusSelect({ task }: { task: Task }) {
  const { t } = useAppTranslation(taskNs);
  const statuses = useTaskStatuses(task.project_id);
  const statusLabel = useStatusLabel();
  const updateTask = useUpdateTask(task.project_id);
  const { canEdit } = usePermissions(task.project_id);
  return (
    <PillSelect
      key={`${task.id}-${task.status}`}
      aria-label={t("field.status")}
      color={statusColor(task, statuses)}
      disabled={!canEdit}
      defaultValue={task.status}
      onChange={(event) => updateTask.mutate({ task, patch: { status: event.currentTarget.value as TaskStatus } })}
    >
      {statuses.map((status) => (
        <option key={status.id} value={status.id}>
          {statusLabel(status)}
        </option>
      ))}
    </PillSelect>
  );
}
