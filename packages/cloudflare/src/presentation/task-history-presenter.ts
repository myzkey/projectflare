/**
 * How HTTP shows a task's recorded changes and a project's report: core's TaskEvent and ProjectReport as the JSON
 * clients have always read (snake_case keys). The one place that knows this shape. HTTP's `json()` turns every key
 * into camelCase on the way out, as it does for every answer.
 */
import type { ProjectReport, ReportTask } from "@projectflare/core/domain/project-report";
import type { TaskEvent } from "@projectflare/core/domain/task-history";

/** A recorded change as JSON. The actor's name is there when it was read with it. */
export type TaskEventJson = {
  id: string;
  task_id: string;
  project_id: string;
  field: string;
  old_value: unknown;
  new_value: unknown;
  actor_user_id: string | null;
  actor_type: TaskEvent["actorType"];
  source: TaskEvent["source"];
  operation_id: string;
  automation_depth: number;
  occurred_at: string;
  root_operation_id?: string;
  actor_name?: string | null;
};

/** Only the keys whose value is defined: a field the entity does not carry is not in the JSON. */
function defined<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as T;
}

export function presentTaskEvent(event: TaskEvent): TaskEventJson {
  return defined({
    id: event.id,
    task_id: event.taskId,
    project_id: event.projectId,
    field: event.field,
    old_value: event.oldValue,
    new_value: event.newValue,
    actor_user_id: event.actorUserId,
    actor_type: event.actorType,
    source: event.source,
    operation_id: event.operationId,
    automation_depth: event.automationDepth,
    occurred_at: event.occurredAt,
    root_operation_id: event.rootOperationId,
    actor_name: event.actorName,
  });
}

export function presentTaskEvents(events: TaskEvent[]): TaskEventJson[] {
  return events.map(presentTaskEvent);
}

export type ReportTaskJson = {
  id: string;
  task_key: string | null;
  title: string;
  status: string;
  assignee_name: string | null;
  due_on: string | null;
};

export type ProjectReportJson = {
  from: string;
  to: string;
  created: ReportTaskJson[];
  completed: Array<ReportTaskJson & { completed_at: string }>;
  transitions: Array<{ status: string; count: number }>;
  open_with_due_date: ReportTaskJson[];
  flow: {
    completed_count: number;
    median_lead_time_hours: number | null;
    median_cycle_time_hours: number | null;
    rework_count: number;
  };
  truncated: boolean;
};

function presentReportTask(task: ReportTask): ReportTaskJson {
  return {
    id: task.id,
    task_key: task.taskKey,
    title: task.title,
    status: task.status,
    assignee_name: task.assigneeName,
    due_on: task.dueOn,
  };
}

export function presentProjectReport(report: ProjectReport): ProjectReportJson {
  return {
    from: report.from,
    to: report.to,
    created: report.created.map(presentReportTask),
    completed: report.completed.map((task) => ({ ...presentReportTask(task), completed_at: task.completedAt })),
    transitions: report.transitions.map(({ status, count }) => ({ status, count })),
    open_with_due_date: report.openWithDueDate.map(presentReportTask),
    flow: {
      completed_count: report.flow.completedCount,
      median_lead_time_hours: report.flow.medianLeadTimeHours,
      median_cycle_time_hours: report.flow.medianCycleTimeHours,
      rework_count: report.flow.reworkCount,
    },
    truncated: report.truncated,
  };
}
