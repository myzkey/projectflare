/**
 * A backup of an instance and its restore (docs/backup.md): what a backup must be to be restored here, which rows and
 * files it may bring, and when a restore is complete. Rows go out and come back as they are stored: no other domain
 * rule applies to them, except that a row of an older release gets the columns added since as its migration set them
 * (`withNewerColumns`).
 */
import { ApplicationError } from "./errors";
import { wasReviewStatusByName } from "./task-status";

export const backupFormat = "projectflare-backup";
export const backupFormatVersion = 1;
/** Rows in one page of a table, out and back in. */
export const backupPageSize = 500;

/** A table a backup holds: its columns, its primary key and the columns that point into the same table. */
export type BackupTableShape = {
  name: string;
  columns: readonly string[];
  key: readonly string[];
  links: readonly string[];
};

/** What a backup holds, and what it is checked against when restored. */
export type BackupManifest = {
  format: string;
  formatVersion: number;
  tables: { name: string; count: number; columns?: string[] }[];
  files: { count: number };
};

/** One row as a backup holds it: column to value. */
export type BackupRow = Record<string, unknown>;

/** Files of the instance's bucket that belong to the instance itself, not to its content: never in a backup. */
export const isInstanceFile = (key: string) => key.startsWith(".projectflare/");

const restoreIdPattern = /^[A-Za-z0-9_-]{8,64}$/;

/** A restore's id, chosen by the caller: 8 to 64 letters, digits, `_` or `-` (400 `invalid_restore_id`). */
export function parseRestoreId(value: unknown): string {
  if (typeof value !== "string" || !restoreIdPattern.test(value)) throw new ApplicationError("invalid_restore_id", 400);
  return value;
}

/** The table of this name a backup may hold (400 `unknown_backup_table` for any other). */
export function backupTable(name: string, tableOf: (name: string) => BackupTableShape | null): BackupTableShape {
  const table = tableOf(name);
  if (!table) throw new ApplicationError("unknown_backup_table", 400, { table: name });
  return table;
}

/**
 * The manifest of a backup this version can restore: of this format and format version, of tables it knows, with no
 * column it does not know (a backup of a newer version: 409 `backup_from_newer_version`, restore it into that one).
 */
export function checkBackupManifest(
  value: unknown,
  tableOf: (name: string) => BackupTableShape | null,
): BackupManifest {
  const manifest = value as BackupManifest | null;
  if (manifest?.format !== backupFormat) throw new ApplicationError("invalid_backup", 400, { field: "format" });
  if (manifest.formatVersion !== backupFormatVersion) {
    throw new ApplicationError("unsupported_backup_version", 400, { formatVersion: manifest.formatVersion });
  }
  if (!Array.isArray(manifest.tables)) throw new ApplicationError("invalid_backup", 400, { field: "tables" });
  for (const table of manifest.tables) {
    const known = new Set<string>(backupTable(table.name, tableOf).columns);
    const unknown = (table.columns ?? []).filter((column) => !known.has(column));
    if (unknown.length) throw new ApplicationError("backup_from_newer_version", 409, { table: table.name, unknown });
  }
  return manifest;
}

/**
 * A page of a table's rows as sent: at most a page, each an object of known columns with its whole key (400
 * `invalid_backup_rows`; an unknown column is 409 `backup_from_newer_version`). Values that are objects are no
 * column's value and are left out.
 */
export function checkBackupRows(table: BackupTableShape, rows: unknown): BackupRow[] {
  if (!Array.isArray(rows) || rows.length > backupPageSize) {
    throw new ApplicationError("invalid_backup_rows", 400, { max: backupPageSize });
  }
  const known = new Set<string>(table.columns);
  return rows.map((row) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) throw new ApplicationError("invalid_backup_rows", 400);
    const entries = Object.entries(row as BackupRow);
    const unknown = entries.filter(([column]) => !known.has(column)).map(([column]) => column);
    if (unknown.length) throw new ApplicationError("backup_from_newer_version", 409, { table: table.name, unknown });
    for (const column of table.key) {
      if ((row as BackupRow)[column] === undefined) {
        throw new ApplicationError("invalid_backup_rows", 400, { missing: column });
      }
    }
    return Object.fromEntries(entries.filter(([, value]) => value === null || typeof value !== "object"));
  });
}

/**
 * A row of an older release with the columns added since, set as their migration set them for the rows it found (a
 * newer release's rows already have them): a status without `is_review` gets it from the name guess it replaced.
 */
export function withNewerColumns(table: BackupTableShape, row: BackupRow): BackupRow {
  if (table.name !== "task_statuses" || row.is_review !== undefined) return row;
  const status = { id: String(row.id ?? ""), name: String(row.name ?? "") };
  return { ...row, is_review: wasReviewStatusByName(status) ? 1 : 0 };
}

/** A row to insert: its links into the same table are null until every row of the table is in. */
export function withoutLinks(table: BackupTableShape, row: BackupRow): BackupRow {
  const copy = { ...row };
  for (const column of table.links) if (column in copy) copy[column] = null;
  return copy;
}

/** The links a row sets once every row of its table is in: its key and its links that are not null, or null. */
export function linksOf(table: BackupTableShape, row: BackupRow): { key: BackupRow; links: BackupRow } | null {
  const links = Object.fromEntries(table.links.filter((column) => row[column] != null).map((c) => [c, row[c]]));
  if (!Object.keys(links).length) return null;
  return { key: Object.fromEntries(table.key.map((column) => [column, row[column]])), links };
}

/** A file a backup may bring: a key of at most 1024 characters, not one of the instance's own files. */
export function parseBackupFileKey(key: string | null): string {
  if (!key || key.length > 1024 || isInstanceFile(key)) throw new ApplicationError("invalid_backup_file", 400);
  return key;
}

export type RestoreDifference = { name: string; expected: number; restored: number };

/** What a restore holds that its manifest does not say: the tables and the files whose counts differ. */
export function restoreDifferences(
  manifest: BackupManifest,
  restored: { tables: Map<string, number>; files: number },
): RestoreDifference[] {
  const differences: RestoreDifference[] = [];
  for (const table of manifest.tables) {
    const count = restored.tables.get(table.name) ?? 0;
    if (count !== table.count) differences.push({ name: table.name, expected: table.count, restored: count });
  }
  if (restored.files !== manifest.files.count) {
    differences.push({ name: "files", expected: manifest.files.count, restored: restored.files });
  }
  return differences;
}
