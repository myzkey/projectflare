import { ApplicationError } from "./errors";
import { isOpenTask, isOpenTaskIn, type Task, type TaskStatusDefinition } from "./task";
import { type MetricsTask, projectFlowMetrics, type StatusChange } from "./task-metrics";
import { type CalendarDate, parseCalendarDate } from "./values";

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

/** A task as a report reads it: what it lists of the task, and when the task was made. */
export type ReportSourceTask = Pick<Task, "id" | "title" | "status" | "dueOn" | "createdAt"> & {
  taskKey?: string | null;
  assigneeName?: string | null;
};

/**
 * Which of a project's tasks a report of [from, to) can name: those made in the period, those whose status changed in
 * it, and those with a due date that may have been open at its end (a status that is neither done nor archived now,
 * or one that changed after the period). A repository reads exactly the tasks these say, made before
 * `createdBefore` (days compare as text with any stored time of theirs); the report narrows them by instant.
 */
export type ReportTaskQuery = {
  /** Made on or after this day: a day before the period's start (UTC), so a time stored in any form or zone is in. */
  createdFrom: CalendarDate;
  /** Made before this day: two days after the period's end (UTC). */
  createdBefore: CalendarDate;
  /** Status changes in [from, to), read as the status changes are. */
  changedFrom: string;
  changedBefore: string;
  /** Tasks with a due date: whose status is none of `closedStatuses`, or changed at or after `changedSince`. */
  due: { closedStatuses: string[]; changedSince: string; before: CalendarDate | null };
};

const utcDay = (time: number) => new Date(time).toISOString().slice(0, 10) as CalendarDate;

/** The tasks a report of the period needs (see ReportTaskQuery); only what its rules can name. */
export function reportTaskQuery(input: {
  from: string;
  to: string;
  statuses: Pick<TaskStatusDefinition, "id" | "isDone" | "isArchived">[];
  dueBefore?: CalendarDate | null;
}): ReportTaskQuery {
  const from = Date.parse(input.from);
  const to = Date.parse(input.to);
  return {
    createdFrom: utcDay(from - 86_400_000),
    createdBefore: utcDay(to + 2 * 86_400_000),
    changedFrom: input.from,
    changedBefore: input.to,
    due: {
      closedStatuses: input.statuses.filter((status) => !isOpenTask(status)).map((status) => status.id),
      changedSince: input.to,
      before: input.dueBefore ?? null,
    },
  };
}

/**
 * The day before which the open tasks with due dates are listed (the page asks only for those due by the end of the
 * next period); none when not given. A real day as YYYY-MM-DD, or 400 `invalid_date` on `dueBefore`.
 */
export function checkReportDueBefore(value: unknown): CalendarDate | null {
  if (value === null || value === undefined || value === "") return null;
  return parseCalendarDate(value, { field: "dueBefore" });
}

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
  /** The tasks the period's report can name (ReportTaskQuery), at least; others are left out. In the board's order. */
  tasks: ReportSourceTask[];
  /** Status changes in the period. */
  changes: StatusChange[];
  /** Status changes from the end of the period on. */
  laterChanges: StatusChange[];
  statuses: Pick<TaskStatusDefinition, "id" | "position" | "isDone" | "isArchived">[];
  /** Whether the changes given were cut at `maxStatusChanges`. */
  truncated?: boolean;
  /** Only the open tasks due before this day are listed (all of them without it). */
  dueBefore?: CalendarDate | null;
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
  const report = (task: ReportSourceTask): ReportTask => ({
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
    .filter((entry): entry is { task: ReportSourceTask; at: string } => Boolean(entry.task))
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
      .filter((task) => !input.dueBefore || (task.dueOn as string).slice(0, 10) < input.dueBefore)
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
