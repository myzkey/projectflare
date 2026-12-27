import type { MemberUseCasePorts } from "./members";
import type { TaskTemplateRepository } from "./task-templates";
import type { TaskUseCasePorts } from "./tasks";
import type { TaskEvent } from "../domain/task-history";
import type { Recurrence, RecurrencePauseReason, RecurrenceRun, RecurrenceRunStatus } from "../domain/recurrence";
import type { Clock } from "./clock";

export type RecurrenceFields = Pick<
  Recurrence,
  | "template_id"
  | "assignee_user_id"
  | "milestone_id"
  | "rule"
  | "timezone"
  | "starts_on"
  | "ends_on"
  | "due_offset_days"
  | "start_on_occurrence"
  | "skip_if_open"
  | "next_run_at"
>;

export type RecurrenceRepository = {
  /** The project's recurrences, oldest first, with their template's name and latest run. */
  list(projectId: string): Promise<Recurrence[]>;
  findById(id: string): Promise<Recurrence | null>;
  create(recurrence: Recurrence): Promise<void>;
  update(id: string, fields: Partial<RecurrenceFields>, now: string): Promise<void>;
  delete(id: string): Promise<void>;
  pause(id: string, reason: RecurrencePauseReason, now: string): Promise<void>;
  resume(id: string, nextRunAt: string | null, now: string): Promise<void>;
  /** Pauses the template's recurrences that are not paused yet, with the reason given; paused ones stay as they are. */
  pauseForTemplate(templateId: string, reason: RecurrencePauseReason, now: string): Promise<void>;
  /** The latest runs, newest occurrence first. */
  listRuns(recurrenceId: string, limit: number): Promise<RecurrenceRun[]>;
  /** How many recurrences the project has, paused ones too. */
  count(projectId: string): Promise<number>;
  /**
   * Recurrences not paused whose next run is due: at most `perProject` of each project and `limit` in all, taken in
   * turn (every project's earliest, then every project's second, and so on).
   */
  listDue(now: string, limit: number, perProject: number): Promise<Recurrence[]>;
  milestoneExists(projectId: string, milestoneId: string): Promise<boolean>;

  /**
   * Records an occurrence as running, first: the run's id, or, when the occurrence already has a run (another
   * worker, or an earlier attempt), that run instead.
   */
  startRun(input: {
    id: string;
    recurrenceId: string;
    occurrenceDate: string;
    now: string;
  }): Promise<{ started: true; run: RecurrenceRun } | { started: false; run: RecurrenceRun }>;
  /**
   * Takes over a run still marked running that its attempt gave back (after a failure) or left (its worker
   * stopped before `staleBefore`): its attempts, or null when another attempt holds it.
   */
  retakeRun(runId: string, now: string, staleBefore: string): Promise<number | null>;
  finishRun(
    runId: string,
    status: Exclude<RecurrenceRunStatus, "running">,
    result: { taskId?: string | null; error?: string | null },
    now: string,
  ): Promise<void>;
  /** Gives a run back after a failed attempt, with the error: the next attempt takes it over at once. */
  releaseRun(runId: string, error: string, now: string): Promise<void>;
  /** Records occurrences that were not made (missed); ones already recorded stay as they are. */
  recordMissed(recurrenceId: string, dates: string[], ids: () => string, now: string): Promise<void>;
  /** Moves the next run on, only if it is still `expected` (a change made meanwhile is kept). */
  advance(id: string, expected: string | null, nextRunAt: string | null, now: string): Promise<void>;
  /** The task the latest created run made, if any. */
  lastCreatedTaskId(recurrenceId: string): Promise<string | null>;
  /** The recurrence whose run made the task, with its template's name and the occurrence; null for any other task. */
  findByTask(taskId: string): Promise<TaskRecurrenceOrigin | null>;
};

/** Where a task made by a recurrence came from, for its details ("From recurrence: <template>"). */
export type TaskRecurrenceOrigin = { id: string; template_name: string | null; occurrence_date: string };

export type RecurrenceUseCasePorts = {
  recurrences: RecurrenceRepository;
  templates: Pick<TaskTemplateRepository, "list">;
  members: Pick<MemberUseCasePorts["members"], "findProjectAccess"> | null;
  ids: { create(): string };
  clock: Clock;
};

/** Making the task of an occurrence: the task ports too, and where its follow-up work is sent. */
export type RecurrenceRunPorts = RecurrenceUseCasePorts & {
  tasks: TaskUseCasePorts;
  followUps: { request(events: TaskEvent[]): Promise<void> };
};
