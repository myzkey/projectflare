import type { Messages, Task, TaskStatus, TaskStatusDefinition } from "@projectflare/admin";
import { PillSelect } from "@projectflare/ui";
import { statusLabel } from "@/shared/tasks/status-label";
import { statusColor } from "./task-tree";

export function StatusSelect(props: {
  task: Task;
  statuses: TaskStatusDefinition[];
  onSaveTask(task: Task, patch: Partial<Task>): Promise<void>;
  messages: Messages;
}) {
  return (
    <PillSelect
      aria-label={props.messages.overview.columnStatus}
      color={statusColor(props.task, props.statuses)}
      defaultValue={props.task.status}
      onChange={(event) => void props.onSaveTask(props.task, { status: event.currentTarget.value as TaskStatus })}
    >
      {props.statuses.map((status) => (
        <option key={status.id} value={status.id}>
          {statusLabel(status, props.messages)}
        </option>
      ))}
    </PillSelect>
  );
}
