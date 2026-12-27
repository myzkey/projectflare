/**
 * Flow metrics computed from the status history (task_events with field = "status"). They are read-time
 * projections: never stored, so they always agree with the history they come from.
 */
export type StatusChange = { task_id: string; from: string | null; to: string; at: string };
export type MetricsTask = { id: string; status: string; created_at: string };
/** A status as the metrics need it: whether a task in it is finished. */
export type MetricsStatus = { id: string; position: number; isDone: boolean };

export type TaskFlow = {
  taskId: string;
  /** Created → completed (the last time it entered a done status). */
  leadTimeHours: number | null;
  /** First left the first status → completed. */
  cycleTimeHours: number | null;
  /** Times it went back out of a done status. */
  reworkCount: number;
  hoursInStatus: Record<string, number>;
};

const hours = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 3_600_000;

/**
 * The most status changes one metrics or report request works on. Past it the newest are used (the report's look
 * past its period, the oldest) and the result says `truncated`: what a project's flow costs to compute is bounded
 * however many changes it has.
 */
export const maxStatusChanges = 50_000;

const doneStatuses = (statuses: MetricsStatus[]) =>
  new Set(statuses.filter((status) => status.isDone).map((status) => status.id));

export function taskFlow(task: MetricsTask, changes: StatusChange[], statuses: MetricsStatus[], now: string): TaskFlow {
  const own = changes.filter((change) => change.task_id === task.id);
  return flowOf(task, own, doneStatuses(statuses), now);
}

/** A task's flow from its own status changes (in any order). */
function flowOf(task: MetricsTask, changes: StatusChange[], done: Set<string>, now: string): TaskFlow {
  const ordered = [...changes].sort((a, b) => a.at.localeCompare(b.at));
  const hoursInStatus: Record<string, number> = {};
  let status = ordered[0]?.from ?? task.status;
  let since = task.created_at;
  let started: string | null = null;
  let completed: string | null = null;
  let reworkCount = 0;

  for (const change of ordered) {
    hoursInStatus[status] = (hoursInStatus[status] ?? 0) + Math.max(0, hours(since, change.at));
    if (!started && !done.has(change.to)) started = change.at;
    if (done.has(change.to)) {
      started ??= change.at;
      completed = change.at;
    } else if (done.has(status)) {
      reworkCount += 1;
      completed = null;
    }
    status = change.to;
    since = change.at;
  }
  hoursInStatus[status] = (hoursInStatus[status] ?? 0) + Math.max(0, hours(since, now));

  return {
    taskId: task.id,
    leadTimeHours: completed ? hours(task.created_at, completed) : null,
    cycleTimeHours: completed && started ? hours(started, completed) : null,
    reworkCount,
    hoursInStatus,
  };
}

export type ProjectFlowMetrics = {
  completedCount: number;
  medianLeadTimeHours: number | null;
  medianCycleTimeHours: number | null;
  reworkCount: number;
  hoursInStatus: Record<string, number>;
  /** Tasks entering a done status per day (UTC date), oldest first. */
  throughput: { date: string; completed: number }[];
};

export function projectFlowMetrics(
  tasks: MetricsTask[],
  changes: StatusChange[],
  statuses: MetricsStatus[],
  now: string,
): ProjectFlowMetrics {
  const done = doneStatuses(statuses);
  // Each task's changes, grouped in one pass: the work grows with tasks + changes, not their product.
  const byTask = new Map<string, StatusChange[]>();
  for (const change of changes) {
    const own = byTask.get(change.task_id);
    if (own) own.push(change);
    else byTask.set(change.task_id, [change]);
  }
  const flows = tasks.map((task) => flowOf(task, byTask.get(task.id) ?? [], done, now));
  const hoursInStatus: Record<string, number> = {};
  for (const flow of flows) {
    for (const [status, value] of Object.entries(flow.hoursInStatus)) {
      hoursInStatus[status] = (hoursInStatus[status] ?? 0) + value;
    }
  }
  const perDay = new Map<string, number>();
  for (const change of changes) {
    if (done.has(change.to)) perDay.set(change.at.slice(0, 10), (perDay.get(change.at.slice(0, 10)) ?? 0) + 1);
  }
  const completed = flows.filter((flow) => flow.leadTimeHours !== null);
  return {
    completedCount: completed.length,
    medianLeadTimeHours: median(completed.map((flow) => flow.leadTimeHours as number)),
    medianCycleTimeHours: median(
      completed.map((flow) => flow.cycleTimeHours).filter((value): value is number => value !== null),
    ),
    reworkCount: flows.reduce((sum, flow) => sum + flow.reworkCount, 0),
    hoursInStatus,
    throughput: [...perDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, count]) => ({ date, completed: count })),
  };
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? (sorted[middle] as number)
    : ((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2;
}
