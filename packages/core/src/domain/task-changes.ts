/**
 * The changes of a project's task list since a client read it (GET /api/projects/:projectId/tasks?changedSince=):
 * what a cursor is, and when the changes can stand for a full read. Every write of a task raises the project's
 * change counter and gives the task the raised value, in the same transaction (the repository's mechanics); the
 * rules here say which counter values a client may read from.
 */
import { ApplicationError } from "./errors";
import { maxTasksPerProject } from "./task-input";

/** Where a client's copy of a project's task list stands: the project's change counter when it was read. */
export type TaskChangeCursor = number & { readonly __brand: "TaskChangeCursor" };

/**
 * At most this many changed tasks are sent as changes: past it a full read is asked for (a fifth of the list at
 * the limit, where the changes would be most of a full read's work anyway).
 */
export const maxTaskChangesPerRead = 2000;

/** A cursor as the API gives it (the counter in decimal). */
export function encodeTaskChangeCursor(cursor: TaskChangeCursor): string {
  return String(cursor);
}

/** A cursor a client sent; 400 invalid_cursor when it is not one the API could have given. */
export function parseTaskChangeCursor(value: unknown): TaskChangeCursor {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]{0,14})$/.test(value)) {
    throw new ApplicationError("invalid_cursor", 400, { field: "changedSince" });
  }
  return Number(value) as TaskChangeCursor;
}

/** A project's change counters, as stored. */
export type TaskChangeState = {
  /** Raised by every write of one of its tasks. */
  changeSeq: number;
  /** The counter at the last change the changes cannot describe (its key): a cursor below it reads everything. */
  resetSeq: number;
  /** The project's task counter (every task is made with the next number): past the limit, it may hold more. */
  lastTaskNumber: number;
};

/**
 * The cursor a full read of the list gives, read before the list (so no change the list misses is below it), or
 * null when changes cannot follow it: a project whose counter is past the limit is listed by its first
 * `maxTasksPerProject` tasks in the board's order, which a task's change can move in or out of.
 */
export function cursorOfFullRead(state: TaskChangeState | null): TaskChangeCursor | null {
  if (!state || state.lastTaskNumber > maxTasksPerProject) return null;
  return state.changeSeq as TaskChangeCursor;
}

/**
 * Whether the changes since `cursor` can be read instead of the whole list: not when the project's counter is past
 * the limit (see cursorOfFullRead), the cursor is from before a change the changes cannot describe, or it is ahead
 * of the project (another database, a restored backup).
 */
export function changesCanFollow(state: TaskChangeState, cursor: TaskChangeCursor): boolean {
  return state.lastTaskNumber <= maxTasksPerProject && cursor >= state.resetSeq && cursor <= state.changeSeq;
}

/** The header the whole list's answer gives its cursor in (none: changes cannot follow that read). */
export const taskCursorHeader = "x-task-cursor";
