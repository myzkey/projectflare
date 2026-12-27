import { ApplicationError } from "../../domain/errors";
import {
  addDays,
  checkLocalDate,
  checkRecurrenceRule,
  checkTimeZone,
  dueOccurrences,
  localDate,
  nextOccurrence,
  nextRunFrom,
  occurrenceInstant,
  type Recurrence,
  type RecurrenceRun,
  templateDeletedPauseReason,
} from "../../domain/recurrence";
import { isOpenTaskIn, taskTagLimits } from "../../domain/task";
import type { ChangeContext } from "../../domain/task-history";
import type { RecurrenceFields, RecurrenceRunPorts, RecurrenceUseCasePorts } from "../../ports/recurrences";
import type { RecurrenceQueueMessage } from "../../ports/queue";
import { assignableUserIdUseCase } from "./manage-members";
import { createTaskWithHistoryUseCase, listTaskStatusesUseCase } from "./manage-tasks";

export type RecurrenceInput = {
  templateId?: unknown;
  rule?: unknown;
  timezone?: unknown;
  startsOn?: unknown;
  endsOn?: unknown;
  dueOffsetDays?: unknown;
  startOnOccurrence?: unknown;
  skipIfOpen?: unknown;
  assigneeUserId?: unknown;
  milestoneId?: unknown;
};

/**
 * The most runs a recurrence lists; the most attempts at one occurrence before it is recorded as failed; the most
 * recurrences a project may have; and the most due recurrences one cron pass sends, in all and per project
 * (docs/limits.md, "Scheduled work").
 */
export const recurrenceLimits = { runs: 100, attempts: 5, perProject: 100, perCronPass: 500, perProjectPerPass: 100 };
/** A run left running this long by a worker that stopped is taken over by the next attempt. */
const staleRunMs = 15 * 60 * 1000;

export function listRecurrencesUseCase(projectId: string, ports: RecurrenceUseCasePorts) {
  return ports.recurrences.list(projectId);
}

export async function listRecurrenceRunsUseCase(
  input: { projectId: string; recurrenceId: string },
  ports: RecurrenceUseCasePorts,
): Promise<RecurrenceRun[]> {
  await find(input.projectId, input.recurrenceId, ports);
  return ports.recurrences.listRuns(input.recurrenceId, recurrenceLimits.runs);
}

/** The recurrence that made a task (its details show "From recurrence: <template>"), or null. */
export function recurrenceOfTaskUseCase(taskId: string, ports: Pick<RecurrenceUseCasePorts, "recurrences">) {
  return ports.recurrences.findByTask(taskId);
}

/** A new recurrence: its first run is the first occurrence still ahead (one in the past is not made). */
export async function createRecurrenceUseCase(
  input: { projectId: string; userId: string | null } & RecurrenceInput,
  ports: RecurrenceUseCasePorts,
): Promise<Recurrence> {
  const fields = await checkFields(input.projectId, input, null, ports);
  const now = ports.clock.now();
  const recurrence: Recurrence = {
    id: ports.ids.create(),
    project_id: input.projectId,
    ...fields,
    next_run_at: nextRunFrom(fields, now),
    paused_at: null,
    paused_reason: null,
    created_by_user_id: input.userId,
    created_at: now,
    updated_at: now,
  };
  const limitReached = () =>
    new ApplicationError("recurrence_limit_reached", 409, { max: recurrenceLimits.perProject });
  if ((await ports.recurrences.count(input.projectId)) >= recurrenceLimits.perProject) throw limitReached();
  await ports.recurrences.create(recurrence);
  // Counted again: if concurrent creates passed together, this one is undone (at worst both are).
  if ((await ports.recurrences.count(input.projectId)) > recurrenceLimits.perProject) {
    await ports.recurrences.delete(recurrence.id);
    throw limitReached();
  }
  return (await ports.recurrences.findById(recurrence.id)) ?? recurrence;
}

/**
 * Changes a recurrence; what is left out stays as it is. A change to when it runs (rule, zone, start, end) moves
 * its next run to the first occurrence from now; runs and tasks already made are not touched.
 */
export async function updateRecurrenceUseCase(
  input: { projectId: string; recurrenceId: string } & RecurrenceInput,
  ports: RecurrenceUseCasePorts,
): Promise<Recurrence> {
  const current = await find(input.projectId, input.recurrenceId, ports);
  const fields = await checkFields(input.projectId, input, current, ports);
  const timing = ["rule", "timezone", "startsOn", "endsOn"].some(
    (key) => input[key as keyof RecurrenceInput] !== undefined,
  );
  const patch: Partial<RecurrenceFields> = { ...fields };
  delete patch.next_run_at;
  if (timing && !current.paused_at) patch.next_run_at = nextRunFrom(fields, ports.clock.now());
  await ports.recurrences.update(current.id, patch, ports.clock.now());
  return (await ports.recurrences.findById(current.id)) ?? current;
}

/** Deletes a recurrence and its runs; the tasks it made stay. */
export async function deleteRecurrenceUseCase(
  input: { projectId: string; recurrenceId: string },
  ports: RecurrenceUseCasePorts,
): Promise<void> {
  await find(input.projectId, input.recurrenceId, ports);
  await ports.recurrences.delete(input.recurrenceId);
}

export async function pauseRecurrenceUseCase(
  input: { projectId: string; recurrenceId: string },
  ports: RecurrenceUseCasePorts,
): Promise<Recurrence> {
  const current = await find(input.projectId, input.recurrenceId, ports);
  if (!current.paused_at) await ports.recurrences.pause(current.id, "user", ports.clock.now());
  return (await ports.recurrences.findById(current.id)) ?? current;
}

/** Starts making tasks again, from the first occurrence ahead: the ones while it was paused are not made. */
export async function resumeRecurrenceUseCase(
  input: { projectId: string; recurrenceId: string },
  ports: RecurrenceUseCasePorts,
): Promise<Recurrence> {
  const current = await find(input.projectId, input.recurrenceId, ports);
  if (!current.template_id || !(await templateOf(current.project_id, current.template_id, ports))) {
    throw new ApplicationError("recurrence_template_missing", 409);
  }
  const now = ports.clock.now();
  await ports.recurrences.resume(current.id, nextRunFrom(current, now), now);
  return (await ports.recurrences.findById(current.id)) ?? current;
}

/**
 * Cron: for each recurrence whose next run is due, the latest due occurrence, to make (one message each). The
 * ones before it, if the cron did not run for a while, are recorded as missed by the run itself.
 */
export async function findDueRecurrencesUseCase(
  ports: RecurrenceUseCasePorts,
  limit = recurrenceLimits.perCronPass,
  perProject = recurrenceLimits.perProjectPerPass,
): Promise<RecurrenceQueueMessage[]> {
  const now = ports.clock.now();
  const messages: RecurrenceQueueMessage[] = [];
  // Projects take turns, so one project's many due recurrences cannot use up a pass; the rest are due next pass.
  for (const recurrence of await ports.recurrences.listDue(now, limit, perProject)) {
    const { due, nextRunAt } = dueOccurrences(recurrence, now, handledBefore(recurrence));
    if (due) messages.push({ type: "recurrence.run", recurrenceId: recurrence.id, occurrenceDate: due });
    // Nothing due after all (its rule changed meanwhile): its next run is put right.
    else await ports.recurrences.advance(recurrence.id, recurrence.next_run_at, nextRunAt, now);
  }
  return messages;
}

/**
 * Makes the task of one occurrence, at most once (docs/recurring-tasks.md, 6): the run is recorded first, and an
 * occurrence that already has one is left alone; the task and the run's result are written together. A failure
 * gives the run back and throws, so the queue tries again; after the last attempt the run is recorded as failed.
 */
export async function runRecurrenceUseCase(message: RecurrenceQueueMessage, ports: RecurrenceRunPorts): Promise<void> {
  const recurrence = await ports.recurrences.findById(message.recurrenceId);
  if (!recurrence || recurrence.paused_at || !recurrence.next_run_at) return;
  const now = ports.clock.now();
  const date = message.occurrenceDate;
  const next = nextOccurrence(recurrence.rule, recurrence.starts_on, date, recurrence.ends_on);
  const advance = () =>
    ports.recurrences.advance(
      recurrence.id,
      recurrence.next_run_at,
      next ? occurrenceInstant(next, recurrence.timezone) : null,
      now,
    );

  const template = recurrence.template_id
    ? await templateOf(recurrence.project_id, recurrence.template_id, ports)
    : null;
  if (!template) {
    await ports.recurrences.pause(recurrence.id, templateDeletedPauseReason, now);
    return;
  }

  // An occurrence the cron already moved past (a message sent twice) has its run: only the start can tell.
  const started = await ports.recurrences.startRun({
    id: ports.ids.create(),
    recurrenceId: recurrence.id,
    occurrenceDate: date,
    now,
  });
  let attempts = 1;
  if (!started.started) {
    if (started.run.status !== "running") return advance();
    const taken = await ports.recurrences.retakeRun(
      started.run.id,
      now,
      new Date(Date.parse(now) - staleRunMs).toISOString(),
    );
    if (taken === null) return;
    attempts = taken;
  }
  const runId = started.run.id;

  // The occurrences between the last run and this one were not made (the cron stopped, or the rule was resumed).
  const missed = dueOccurrences(
    recurrence,
    occurrenceInstant(date, recurrence.timezone),
    handledBefore(recurrence),
  ).missed.filter((missedDate) => missedDate < date);
  if (missed.length) await ports.recurrences.recordMissed(recurrence.id, missed, () => ports.ids.create(), now);

  try {
    if (recurrence.skip_if_open && (await lastTaskIsOpen(recurrence.id, recurrence.project_id, ports))) {
      await ports.recurrences.finishRun(runId, "skipped", {}, now);
      return advance();
    }
    const assignee = await assigneeFor(recurrence, ports);
    const context: ChangeContext = {
      actorUserId: null,
      actorType: "system",
      source: "automation",
      operationId: `recurrence:${recurrence.id}:${date}`,
      automationDepth: 0,
    };
    const { events } = await createTaskWithHistoryUseCase(
      {
        projectId: recurrence.project_id,
        title: template.title.trim() || template.name,
        description: template.description,
        priority: template.priority,
        categoryId: template.category_id,
        // A template saved before tags had a length limit may hold a longer one: it is left out, not a failed run.
        tags: template.tags.filter((tag) => tag.length <= taskTagLimits.length),
        assigneeUserId: assignee,
        milestoneId: recurrence.milestone_id,
        startsOn: recurrence.start_on_occurrence ? date : null,
        dueOn: addDays(date, recurrence.due_offset_days),
        source: "recurrence",
      },
      ports.tasks,
      context,
      { recurrenceRun: { id: runId, now } },
    );
    await advance();
    await ports.followUps.request(events);
  } catch (error) {
    const reason = (error instanceof Error ? error.message : String(error)).slice(0, 1000);
    if (attempts >= recurrenceLimits.attempts) {
      await ports.recurrences.finishRun(runId, "failed", { error: reason }, now);
      return advance();
    }
    await ports.recurrences.releaseRun(runId, reason, now);
    throw error;
  }
}

/** The last date already handled: the day before the next run's. */
function handledBefore(recurrence: Recurrence) {
  return recurrence.next_run_at ? addDays(localDate(recurrence.next_run_at, recurrence.timezone), -1) : null;
}

/** Whether the task made last time is still open (`isOpenTask`); false when there is none or it was deleted. */
async function lastTaskIsOpen(recurrenceId: string, projectId: string, ports: RecurrenceRunPorts) {
  const taskId = await ports.recurrences.lastCreatedTaskId(recurrenceId);
  const task = taskId ? await ports.tasks.tasks.findById(taskId) : null;
  if (!task) return false;
  const statuses = await listTaskStatusesUseCase(projectId, ports.tasks);
  return isOpenTaskIn(task, statuses);
}

/** The recurrence's assignee, while they still have access to the project; otherwise the task has none. */
async function assigneeFor(recurrence: Recurrence, ports: RecurrenceRunPorts) {
  if (!recurrence.assignee_user_id || !ports.members) return null;
  try {
    return await assignableUserIdUseCase(recurrence.project_id, recurrence.assignee_user_id, {
      members: ports.members,
    });
  } catch {
    return null;
  }
}

async function find(projectId: string, recurrenceId: string, ports: RecurrenceUseCasePorts) {
  const recurrence = await ports.recurrences.findById(recurrenceId);
  if (!recurrence || recurrence.project_id !== projectId) throw new ApplicationError("recurrence_not_found", 404);
  return recurrence;
}

async function templateOf(projectId: string, templateId: string, ports: RecurrenceUseCasePorts) {
  return (await ports.templates.list(projectId)).find((template) => template.id === templateId) ?? null;
}

function checkBoolean(value: unknown, code: string): boolean {
  if (typeof value !== "boolean") throw new ApplicationError(code, 400);
  return value;
}

async function checkFields(
  projectId: string,
  input: RecurrenceInput,
  current: Recurrence | null,
  ports: RecurrenceUseCasePorts,
): Promise<Omit<RecurrenceFields, "next_run_at"> & { next_run_at: string | null }> {
  const given = (key: keyof RecurrenceInput) => input[key] !== undefined || !current;
  let templateId = current?.template_id ?? null;
  if (given("templateId")) {
    templateId = typeof input.templateId === "string" && input.templateId ? input.templateId : null;
    if (!templateId) throw new ApplicationError("recurrence_template_required", 400);
    if (!(await templateOf(projectId, templateId, ports))) throw new ApplicationError("template_not_found", 400);
  }
  const timezone = given("timezone") ? checkTimeZone(input.timezone) : (current?.timezone as string);
  const startsOn =
    input.startsOn !== undefined && input.startsOn !== null && input.startsOn !== ""
      ? checkLocalDate(input.startsOn, "recurrence_starts_on_invalid")
      : (current?.starts_on ?? localDate(ports.clock.now(), timezone));
  let endsOn = current?.ends_on ?? null;
  if (input.endsOn !== undefined) {
    endsOn =
      input.endsOn === null || input.endsOn === "" ? null : checkLocalDate(input.endsOn, "recurrence_ends_on_invalid");
  }
  if (endsOn && endsOn < startsOn) throw new ApplicationError("recurrence_ends_before_start", 400);
  let dueOffsetDays = current?.due_offset_days ?? 0;
  if (input.dueOffsetDays !== undefined) {
    const value = input.dueOffsetDays;
    if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > 365) {
      throw new ApplicationError("recurrence_due_offset_invalid", 400);
    }
    dueOffsetDays = value as number;
  }
  let assigneeUserId = current?.assignee_user_id ?? null;
  if (input.assigneeUserId !== undefined) {
    const id = typeof input.assigneeUserId === "string" && input.assigneeUserId ? input.assigneeUserId : null;
    assigneeUserId = ports.members ? await assignableUserIdUseCase(projectId, id, { members: ports.members }) : id;
  }
  let milestoneId = current?.milestone_id ?? null;
  if (input.milestoneId !== undefined) {
    milestoneId = typeof input.milestoneId === "string" && input.milestoneId ? input.milestoneId : null;
    if (milestoneId && !(await ports.recurrences.milestoneExists(projectId, milestoneId))) {
      throw new ApplicationError("milestone_not_found", 400);
    }
  }
  return {
    template_id: templateId,
    assignee_user_id: assigneeUserId,
    milestone_id: milestoneId,
    rule: given("rule") ? checkRecurrenceRule(input.rule) : (current?.rule as Recurrence["rule"]),
    timezone,
    starts_on: startsOn,
    ends_on: endsOn,
    due_offset_days: dueOffsetDays,
    start_on_occurrence:
      input.startOnOccurrence !== undefined
        ? checkBoolean(input.startOnOccurrence, "recurrence_start_on_occurrence_invalid")
        : (current?.start_on_occurrence ?? true),
    skip_if_open:
      input.skipIfOpen !== undefined
        ? checkBoolean(input.skipIfOpen, "recurrence_skip_if_open_invalid")
        : (current?.skip_if_open ?? false),
    next_run_at: current?.next_run_at ?? null,
  };
}
