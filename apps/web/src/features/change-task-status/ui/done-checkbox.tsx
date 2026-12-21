import { RowCheckbox } from "@projectflare/ui";
import { usePermissions } from "@/entities/project";
import { useTaskStatuses, useUpdateTask } from "@/entities/task";
import type { Task } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { changeTaskStatusNs } from "../i18n";
import { doneToggle, isDoneStatus } from "../model/done-status";

/** Ticks a task off (into a done status) or back on. Viewers see it, ticked or not, but can't change it. */
export function DoneCheckbox({ task }: { task: Task }) {
  const { t } = useAppTranslation(changeTaskStatusNs);
  const statuses = useTaskStatuses(task.project_id);
  const updateTask = useUpdateTask(task.project_id);
  const { canEdit } = usePermissions(task.project_id);
  const done = isDoneStatus(task, statuses);
  return (
    <RowCheckbox
      aria-label={done ? t("markOpen", { title: task.title }) : t("markDone", { title: task.title })}
      checked={done}
      disabled={!canEdit || !statuses.length}
      onChange={(event) => {
        const patch = doneToggle(task, statuses, event.currentTarget.checked);
        if (patch) updateTask.mutate({ task, patch });
      }}
    />
  );
}
