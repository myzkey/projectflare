import { Icon, IconSelect } from "@projectflare/ui";
import { ArrowDown, ArrowRight, ArrowUp, ChevronsUp, type LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { usePermissions } from "@/entities/project";
import { priorities, taskNs, useUpdateTask } from "@/entities/task";
import type { Task, TaskPriority } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";

const priorityIcons: Record<TaskPriority, { icon: LucideIcon; tone: ComponentProps<typeof Icon>["tone"] }> = {
  low: { icon: ArrowDown, tone: "subtle" },
  medium: { icon: ArrowRight, tone: "info" },
  high: { icon: ArrowUp, tone: "warning" },
  urgent: { icon: ChevronsUp, tone: "danger" },
};

/** Changes a task's priority in place. */
export function PrioritySelect({ task }: { task: Task }) {
  const { t } = useAppTranslation(taskNs);
  const updateTask = useUpdateTask(task.project_id);
  const { canEdit } = usePermissions(task.project_id);
  const priority = priorityIcons[task.priority] ?? priorityIcons.medium;
  return (
    <IconSelect
      key={`${task.id}-${task.priority}`}
      icon={<Icon icon={priority.icon} tone={priority.tone} size="sm" />}
      aria-label={t("field.priority")}
      disabled={!canEdit}
      defaultValue={task.priority}
      onChange={(event) => updateTask.mutate({ task, patch: { priority: event.currentTarget.value as TaskPriority } })}
    >
      {priorities.map((value) => (
        <option key={value} value={value}>
          {t(`priority.${value}`)}
        </option>
      ))}
    </IconSelect>
  );
}
