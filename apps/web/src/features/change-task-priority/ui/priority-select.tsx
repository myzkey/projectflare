import { Icon, IconSelect, Inline, Text } from "@projectflare/ui";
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

/** Changes a task's priority in place; `readOnly` only shows it (where another control changes it). */
export function PrioritySelect({ task, readOnly = false }: { task: Task; readOnly?: boolean }) {
  const { t } = useAppTranslation(taskNs);
  const updateTask = useUpdateTask(task.project_id);
  const { canEdit } = usePermissions(task.project_id);
  const priority = priorityIcons[task.priority] ?? priorityIcons.medium;
  if (readOnly) {
    return (
      <Inline gap="xs">
        <Icon icon={priority.icon} tone={priority.tone} size="sm" />
        <Text size="sm">{t(`priority.${task.priority}`)}</Text>
      </Inline>
    );
  }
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
