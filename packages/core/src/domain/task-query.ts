/**
 * Searching a project's tasks and wiki pages in the database: the terms, the text match and the cursor that goes on
 * from the last result. Not a query language: the filters the MCP tools offer, which saved views (#35) also name.
 */
import { ApplicationError } from "./errors";

/** A project's tasks that match all the given filters, at most `limit`, after `after` in the list's order. */
export type TaskSearch = {
  /** Text in the title or description (see `containsPattern`). */
  query: string | null;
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
export type WikiSearch = { query: string | null; limit: number; after: WikiSearchKey | null };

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
 * A LIKE pattern for text that contains `query`, to compare with the column's text in lower case. `%`, `_` and `\`
 * match themselves (escaped with `\`). Only A–Z are folded, as both databases fold them alike (SQLite's lower() and
 * PostgreSQL's under the "C" collation): Japanese has no case, and other letters match as written.
 */
export function containsPattern(query: string): string {
  const folded = query.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
  return `%${folded.replace(/[\\%_]/g, (special) => `\\${special}`)}%`;
}

/** The cursor for the results after this key. */
export function encodeCursor(key: TaskSearchKey | WikiSearchKey): string {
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

/** Values the list sorts by when a task has none: a status no longer defined goes last, as no due date does. */
export const taskSortDefaults = { statusPosition: 999, dueOn: "9999-12-31" } as const;
