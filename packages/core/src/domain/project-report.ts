import { ApplicationError } from "./errors";
import { isOpenTaskIn, type Task, type TaskStatusDefinition } from "./task";
import { type MetricsTask, projectFlowMetrics, type StatusChange } from "./task-metrics";

/** The longest period a report covers: a year, and a day more for a leap year or a clock change. */
export const maxReportDays = 366;

/** A task as a report lists it. */
export type ReportTask = {
  id: string;
  taskKey: string | null;
  title: string;
  /** Its status at the end of the period. */
  status: string;
  assigneeName: string | null;
  dueOn: string | null;
};

export type ProjectReport = {
  from: string;
  to: string;
  /** Tasks created in the period. */
  created: ReportTask[];
  /** Tasks that entered a done status in the period (and were done at its end), last completed first. */
  completed: Array<ReportTask & { completedAt: string }>;
  /** How many times tasks moved into each status in the period, most first. */
  transitions: Array<{ status: string; count: number }>;
  /**
   * Tasks open at the end of the period that have a due date, by due date: the page splits them into overdue and
   * due in the next period by the person's own days.
   */
  openWithDueDate: ReportTask[];
  flow: {
    completedCount: number;
    medianLeadTimeHours: number | null;
    medianCycleTimeHours: number | null;
    reworkCount: number;
  };
  /** More status changes than `maxStatusChanges`: the period's newest ones were used. */
  truncated: boolean;
};

/** Checks a period: two times, the first before the second, at most `maxReportDays` apart. */
export function checkReportPeriod(from: unknown, to: unknown) {
  const start = typeof from === "string" ? Date.parse(from) : Number.NaN;
  const end = typeof to === "string" ? Date.parse(to) : Number.NaN;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > maxReportDays * 86_400_000) {
    throw new ApplicationError("report_period_invalid", 400);
  }
  return { from: new Date(start).toISOString(), to: new Date(end).toISOString() };
}

/** A stored time read as UTC (rows written by CURRENT_TIMESTAMP have no zone). */
const instant = (value: string) =>
  Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value.replace(" ", "T")}Z`);

/**
 * The report of a period [from, to), worked out when it is read from the tasks as they are now and their status
 * changes: those in the period, and those after it (to tell each task's status at its end).
 */
export function buildProjectReport(input: {
  from: string;
  to: string;
  now: string;
  tasks: Task[];
  /** Status changes in the period. */
  changes: StatusChange[];
  /** Status changes from the end of the period on. */
  laterChanges: StatusChange[];
  statuses: Pick<TaskStatusDefinition, "id" | "position" | "isDone" | "isArchived">[];
  /** Whether the changes given were cut at `maxStatusChanges`. */
  truncated?: boolean;
}): ProjectReport {
  const from = Date.parse(input.from);
  const to = Date.parse(input.to);
  const done = new Set(input.statuses.filter((status) => status.isDone).map((status) => status.id));
  // The first change after the period says what a task's status was at its end; otherwise it is the current one.
  const statusAtEnd = new Map<string, string>();
  for (const change of [...input.laterChanges].sort((a, b) => b.at.localeCompare(a.at))) {
    if (change.from) statusAtEnd.set(change.taskId, change.from);
  }
  const existing = input.tasks.filter((task) => instant(task.createdAt) < to);
  const report = (task: Task): ReportTask => ({
    id: task.id,
    taskKey: task.taskKey ?? null,
    title: task.title,
    status: statusAtEnd.get(task.id) ?? task.status,
    assigneeName: task.assigneeName ?? null,
    dueOn: task.dueOn,
  });
  const byId = new Map(existing.map((task) => [task.id, task]));

  const lastCompleted = new Map<string, string>();
  const transitions = new Map<string, number>();
  for (const change of input.changes) {
    const at = Date.parse(change.at);
    if (at < from || at >= to) continue;
    transitions.set(change.to, (transitions.get(change.to) ?? 0) + 1);
    if (done.has(change.to)) lastCompleted.set(change.taskId, change.at);
  }
  const completed = [...lastCompleted]
    .map(([id, at]) => ({ task: byId.get(id), at }))
    .filter((entry): entry is { task: Task; at: string } => Boolean(entry.task))
    .map(({ task, at }) => ({ ...report(task), completedAt: at }))
    // Reopened before the period ended: not counted as completed.
    .filter((task) => done.has(task.status))
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt));

  const changed = new Set(input.changes.map((change) => change.taskId));
  const metricsTasks: MetricsTask[] = existing
    .filter((task) => instant(task.createdAt) >= from || changed.has(task.id))
    .map((task) => ({
      id: task.id,
      status: statusAtEnd.get(task.id) ?? task.status,
      createdAt: new Date(instant(task.createdAt)).toISOString(),
    }));
  const flow = projectFlowMetrics(
    metricsTasks,
    input.changes,
    input.statuses,
    new Date(Math.min(to, Date.parse(input.now))).toISOString(),
  );

  return {
    from: input.from,
    to: input.to,
    created: existing
      .filter((task) => instant(task.createdAt) >= from)
      .sort((a, b) => instant(a.createdAt) - instant(b.createdAt))
      .map(report),
    completed,
    transitions: [...transitions]
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count || a.status.localeCompare(b.status)),
    openWithDueDate: existing
      .map(report)
      .filter((task) => task.dueOn && isOpenTaskIn(task, input.statuses))
      .sort((a, b) => (a.dueOn as string).localeCompare(b.dueOn as string)),
    flow: {
      completedCount: flow.completedCount,
      medianLeadTimeHours: flow.medianLeadTimeHours,
      medianCycleTimeHours: flow.medianCycleTimeHours,
      reworkCount: flow.reworkCount,
    },
    truncated: input.truncated ?? false,
  };
}
