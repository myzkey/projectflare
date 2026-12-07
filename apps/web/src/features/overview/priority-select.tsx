import type { Messages, Task, TaskPriority } from "@projectflare/admin";
import { Icon, IconSelect } from "@projectflare/ui";
import { ArrowDown, ArrowRight, ArrowUp, ChevronsUp, type LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { priorities } from "@/shared/tasks/task-priorities";

const priorityIcons: Record<TaskPriority, { icon: LucideIcon; tone: ComponentProps<typeof Icon>["tone"] }> = {
  low: { icon: ArrowDown, tone: "subtle" },
  medium: { icon: ArrowRight, tone: "info" },
  high: { icon: ArrowUp, tone: "warning" },
  urgent: { icon: ChevronsUp, tone: "danger" },
};

export function PrioritySelect(props: {
  task: Task;
  onSaveTask(task: Task, patch: Partial<Task>): Promise<void>;
  messages: Messages;
}) {
  const priority = priorityIcons[props.task.priority] ?? priorityIcons.medium;
  return (
    <IconSelect
      icon={<Icon icon={priority.icon} tone={priority.tone} size="sm" />}
      aria-label={props.messages.overview.columnPriority}
      defaultValue={props.task.priority}
      onChange={(event) => void props.onSaveTask(props.task, { priority: event.currentTarget.value as TaskPriority })}
    >
      {priorities.map((value) => (
        <option key={value} value={value}>
          {props.messages.priority[value]}
        </option>
      ))}
    </IconSelect>
  );
}
