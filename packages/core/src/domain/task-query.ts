/**
 * Searching a project's tasks and wiki pages in the database: the terms, the text match and the cursor that goes on
 * from the last result. Not a query language: the filters the MCP tools offer, which saved views (#35) also name.
 */
import { ApplicationError } from "./errors";
import type { Brand } from "./values/brand";

/** A project's tasks that match all the given filters, at most `limit`, after `after` in the list's order. */
export type TaskSearch = {
  /** Text in the title or description (see `TextQuery`). */
  query: TextQuery | null;
  status: string | null;
  assigneeUserId: string | null;
  /** Due on or before this day (YYYY-MM-DD); tasks without a due date are left out. */
  dueBefore: string | null;
  limit: number;
  after: TaskSearchKey | null;
};

/** Where a task stands in a project's list: its status's place, its due date, when it was made, its id. */
export type TaskSearchKey = { statusPosition: number; dueOn: string; createdAt: string; id: string };

/** A project's wiki pages whose title or body holds `query`, at most `limit`, after `after` in tree order. */
export type WikiSearch = { query: TextQuery | null; limit: number; after: WikiSearchKey | null };

/** Where a page stands among its project's pages: its place, its last edit (newest first), its id. */
export type WikiSearchKey = { position: number; updatedAt: string; id: string };

/** A page of results, and the cursor for the next one when there are more. */
export type SearchPage<T> = { items: T[]; hasMore: boolean; nextCursor: string | null };

/** The fewest and most results one search returns, and how many without a limit. */
export const searchLimits = { min: 1, max: 200, default: 50 } as const;

export function searchLimit(value: unknown): number {
  const limit = Math.trunc(Number(value ?? searchLimits.default)) || searchLimits.default;
  return Math.min(Math.max(limit, searchLimits.min), searchLimits.max);
}

/** The text sought, or null for none. */
export function searchText(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

/**
 * Text sought in an item's text: it matches where the item's text contains it as written, A–Z matching a–z (only
 * those: Japanese has no case, and other letters match as written). Every character stands for itself, none is a
 * wildcard. How a store finds it is the store's business.
 */
export type TextQuery = Brand<string, "TextQuery">;

/** The text sought, or null for none (empty or only spaces). */
export function textQueryOf(value: unknown): TextQuery | null {
  return searchText(value) as TextQuery | null;
}

/** Where an item stands in a list newest first (a task's comments): when it was made, its id. */
export type NewestFirstKey = { createdAt: string; id: string };

/** The cursor for the results after this key. */
export function encodeCursor(key: TaskSearchKey | WikiSearchKey | NewestFirstKey): string {
  const bytes = new TextEncoder().encode(JSON.stringify(key));
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function decodeCursor(cursor: unknown): Record<string, unknown> | null {
  if (cursor === undefined || cursor === null || cursor === "") return null;
  try {
    const binary = atob(String(cursor).replace(/-/g, "+").replace(/_/g, "/"));
    const parsed: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0))));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    // Reported below.
  }
  throw new ApplicationError("invalid_cursor", 400);
}

export function taskCursorKey(cursor: unknown): TaskSearchKey | null {
  const key = decodeCursor(cursor);
  if (!key) return null;
  const { statusPosition, dueOn, createdAt, id } = key;
  if (
    typeof statusPosition !== "number" ||
    typeof dueOn !== "string" ||
    typeof createdAt !== "string" ||
    typeof id !== "string"
  ) {
    throw new ApplicationError("invalid_cursor", 400);
  }
  return { statusPosition, dueOn, createdAt, id };
}

export function wikiCursorKey(cursor: unknown): WikiSearchKey | null {
  const key = decodeCursor(cursor);
  if (!key) return null;
  const { position, updatedAt, id } = key;
  if (typeof position !== "number" || typeof updatedAt !== "string" || typeof id !== "string") {
    throw new ApplicationError("invalid_cursor", 400);
  }
  return { position, updatedAt, id };
}

/** The key of an opaque cursor of a list newest first (MCP's comments): items older than that one come next. */
export function newestFirstCursorKey(cursor: unknown): NewestFirstKey | null {
  const key = decodeCursor(cursor);
  if (!key) return null;
  const { createdAt, id } = key;
  if (typeof createdAt !== "string" || typeof id !== "string") throw new ApplicationError("invalid_cursor", 400);
  return { createdAt, id };
}

/**
 * Values the list sorts by when a task has none: a status no longer defined goes last, as no due date does. The
 * repositories sort with them, and cursors carry them, so both agree.
 */
export const taskSortDefaults = { statusPosition: 999, dueOn: "9999-12-31" } as const;

const { statusPosition: defaultStatusPosition, dueOn: defaultDueOn } = taskSortDefaults;

/** What the list's order reads of a task. */
type BoardOrdered = { statusPosition?: number | null; dueOn: string | null; createdAt: string; id: string };

/**
 * The list's order (the board's): status place, due date, when made, id, with `taskSortDefaults` for what a task
 * lacks; text by code unit, as the database compares these values (dates in one ISO form, ids of ASCII characters).
 * The same as the repositories' ORDER BY, so a list sorted here or there comes out alike.
 */
export function compareTasksInBoardOrder(a: BoardOrdered, b: BoardOrdered): number {
  // Written out, each key compared once and left as soon as it decides: called some 130,000 times to sort 10,000
  // tasks, where a helper per key and both of `<` and `>` on every key took about five times as long.
  const position = (a.statusPosition ?? defaultStatusPosition) - (b.statusPosition ?? defaultStatusPosition);
  if (position) return position;
  const aDue = a.dueOn ?? defaultDueOn;
  const bDue = b.dueOn ?? defaultDueOn;
  if (aDue !== bDue) return aDue < bDue ? -1 : 1;
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id === b.id ? 0 : a.id < b.id ? -1 : 1;
}
