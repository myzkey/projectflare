import type { MetricsStatus, MetricsTask, StatusChange } from "../domain/task-metrics";
import type { TaskEvent } from "../domain/task-history";
import type { ReportSourceTask, ReportTaskQuery } from "../domain/project-report";

/** How many status changes to read, and which end of the range to keep when there are more. */
export type StatusChangeBound = { limit: number; keep: "newest" | "oldest" };

export type TaskHistoryRepository = {
  listTaskEvents(taskId: string, page: { limit: number; before: string | null }): Promise<TaskEvent[]>;
  /**
   * Status changes of the project's tasks since a time, and before `until` when given (for metrics and reports),
   * oldest first: at most `bound.limit`, the newest or the oldest of them as `bound.keep` says.
   */
  listStatusChanges(
    projectId: string,
    range: { since: string; until?: string },
    bound: StatusChangeBound,
  ): Promise<StatusChange[]>;
  /** Tasks created since a time, or whose status changed since then (before `until` when given), at most `maxTasksPerProject`. */
  listMetricsTasks(projectId: string, since: string, until?: string): Promise<MetricsTask[]>;
  listStatuses(projectId: string): Promise<MetricsStatus[]>;
  /**
   * The project's tasks that `query` names (any of its three kinds, all made before `query.createdBefore`), with only
   * what a report lists of them: at most `maxTasksPerProject`, in no particular order.
   */
  listReportTasks(projectId: string, query: ReportTaskQuery): Promise<ReportSourceTask[]>;
};
