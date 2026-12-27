import type { TaskImportRow } from "@projectflare/admin";
import { importDate, importPriority, taskImportLimits } from "@projectflare/core/domain/task-import";

/** The file as text: UTF-8, with or without a BOM. Anything else (Shift_JIS from older Excel) is refused. */
export function decodeCsv(bytes: ArrayBuffer): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Reads CSV text (RFC 4180): quoted fields, "" inside quotes, CRLF or LF line ends, a leading BOM. Each record
 * keeps its line in the file (where it starts); empty lines are left out.
 */
export function parseCsv(text: string): { line: number; cells: string[] }[] {
  const records: { line: number; cells: string[] }[] = [];
  const source = text.startsWith("\uFEFF") ? text.slice(1) : text;
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let start = 1;
  const end = () => {
    cells.push(cell);
    if (cells.length > 1 || cells[0] !== "") records.push({ line: start, cells });
    cells = [];
    cell = "";
  };
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else {
        if (char === "\n") line += 1;
        cell += char;
      }
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === ",") {
      cells.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[index + 1] === "\n") index += 1;
      end();
      line += 1;
      start = line;
    } else cell += char;
  }
  if (cell !== "" || cells.length) end();
  return records;
}

export const importFields = [
  "title",
  "description",
  "status",
  "priority",
  "assignee",
  "category",
  "milestone",
  "tags",
  "starts_on",
  "due_on",
  "key",
] as const;
export type ImportField = (typeof importFields)[number];
/** Each field's column (its index in the header), or null: not imported. */
export type ImportMapping = Record<ImportField, number | null>;

const headerNames: Record<ImportField, string[]> = {
  title: ["title", "name", "summary", "subject", "task", "件名", "タイトル", "タスク名", "タスク"],
  description: ["description", "details", "body", "notes", "説明", "詳細", "内容"],
  status: ["status", "state", "ステータス", "状態"],
  priority: ["priority", "優先度"],
  assignee: ["assignee", "owner", "assigned to", "担当者", "担当"],
  category: ["category", "カテゴリ", "カテゴリー", "種別"],
  milestone: ["milestone", "マイルストーン"],
  tags: ["tags", "labels", "タグ", "ラベル"],
  starts_on: ["starts_on", "start", "start date", "開始日", "開始"],
  due_on: ["due_on", "due", "due date", "deadline", "期限", "期限日", "期日"],
  key: ["key", "キー"],
};
const normalized = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, " ");

/** The mapping guessed from the header row: the export's own names and common English and Japanese ones. */
export function guessMapping(header: string[]): ImportMapping {
  const columns = header.map(normalized);
  return Object.fromEntries(
    importFields.map((field) => {
      const names = headerNames[field].map(normalized);
      const index = columns.findIndex((column) => names.includes(column));
      return [field, index === -1 ? null : index];
    }),
  ) as ImportMapping;
}

/** The rows to send, by field, from the records after the header. */
export function importRows(records: { line: number; cells: string[] }[], mapping: ImportMapping): TaskImportRow[] {
  return records.map(({ line, cells }) => {
    const row: TaskImportRow = { line };
    for (const field of importFields) {
      const index = mapping[field];
      if (index !== null && cells[index] !== undefined) row[field] = withoutFormulaGuard(cells[index]);
    }
    return row;
  });
}

/**
 * The cell without the ' that the export (`csvCell`) puts before a value a spreadsheet would read as a formula, so a
 * project's own tasks.csv imports back as it was. Only a ' followed by =, +, -, @, a tab or a carriage return.
 */
function withoutFormulaGuard(cell: string) {
  return /^'[=+\-@\t\r]/.test(cell) ? cell.slice(1) : cell;
}

/** What the page can tell at once, before the server checks: a missing title, a bad date or priority, extra cells. */
export function localIssues(row: TaskImportRow, cellCount: number, headerCount: number) {
  const issues: { field: string; code: string }[] = [];
  if (cellCount > headerCount) issues.push({ field: "row", code: "too_many_cells" });
  if (!row.title?.trim()) issues.push({ field: "title", code: "title_required" });
  if (importPriority(row.priority) === undefined) issues.push({ field: "priority", code: "priority_invalid" });
  if (importDate(row.starts_on) === undefined) issues.push({ field: "startsOn", code: "date_invalid" });
  if (importDate(row.due_on) === undefined) issues.push({ field: "dueOn", code: "date_invalid" });
  return issues;
}

export const maxFileRows = taskImportLimits.fileRows;
const chunkSize = taskImportLimits.requestRows;

/** The rows in chunks of the size one request takes, in order. */
export function chunks<T>(items: T[], size = chunkSize): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size));
  return out;
}
