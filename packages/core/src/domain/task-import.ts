/**
 * Importing tasks from a CSV file (docs/csv-import.md). The browser reads the file and maps its columns; these are
 * the values of one row as it sends them, and the rules both sides apply to them. Pure: no I/O.
 */
import type { CalendarDate } from "./values";

/** One row of the file, by field; `line` is its line in the file, for messages. Every value is text as written. */
export type TaskImportRow = {
  line: number;
  key?: string;
  title?: string;
  description?: string;
  status?: string;
  priority?: string;
  assignee?: string;
  category?: string;
  milestone?: string;
  tags?: string;
  startsOn?: string;
  dueOn?: string;
};

export type TaskImportField = Exclude<keyof TaskImportRow, "line">;
export type TaskImportIssue = { field: TaskImportField | "row"; code: string };

export type TaskImportRowResult = {
  line: number;
  /** ok: imported (or would be); skipped: already in the project (its key); warning: maybe a duplicate. */
  result: "ok" | "error" | "skipped" | "warning";
  errors: TaskImportIssue[];
  warnings: TaskImportIssue[];
  taskId?: string;
};

export const taskImportLimits = {
  /** Rows in one file: a larger one is refused before the preview. */
  fileRows: 5000,
  /** Rows in one request. */
  requestRows: 100,
};

/** A date as YYYY-MM-DD or YYYY/MM/DD (with or without a time, which is dropped); null when empty, undefined when invalid. */
export function importDate(value: string | undefined): CalendarDate | null | undefined {
  const text = value?.trim() ?? "";
  if (!text) return null;
  const match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ].*)?$/.exec(text);
  if (!match) return undefined;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined;
  return date.toISOString().slice(0, 10) as CalendarDate;
}

const priorityNames: Record<string, string> = {
  low: "low",
  medium: "medium",
  normal: "medium",
  high: "high",
  urgent: "urgent",
  低: "low",
  中: "medium",
  高: "high",
  緊急: "urgent",
};

/** A priority in English or Japanese; null when empty, undefined when unknown. */
export function importPriority(value: string | undefined): string | null | undefined {
  const text = value?.trim().toLowerCase() ?? "";
  if (!text) return null;
  return priorityNames[text];
}

/**
 * Tags as the export writes them: separated by commas, trimmed, without duplicates. A task keeps the first
 * taskTagLimits.count; a row with a tag longer than taskTagLimits.length is an error (tag_too_long).
 */
export function importTags(value: string | undefined): string[] {
  return [
    ...new Set(
      (value ?? "")
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  ];
}

/** How names are compared: case and surrounding spaces do not matter. */
export const importName = (value: string | undefined) => value?.trim().toLowerCase() ?? "";

/** What makes two tasks look like the same one: the title and the due date (or no due date). */
export const duplicateKey = (title: string, dueOn: string | null) =>
  `${title.trim().toLowerCase()}\u0000${dueOn ?? ""}`;

/**
 * The task number a key cell can name, or null when it names none. A task's key is its project's key and its number
 * (PF-142), compared as `importName`: so only a cell ending in "-" and a number (no leading zero) can be one.
 */
export function importKeyNumber(key: string | undefined): number | null {
  const match = /-([1-9][0-9]*)$/.exec(importName(key));
  const number = match ? Number(match[1]) : Number.NaN;
  return Number.isSafeInteger(number) ? number : null;
}
