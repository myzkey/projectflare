/**
 * The backup folder of `scripts/cloudflare/backup.ts` (docs/backup.md): its manifest, checksums and checks. Kept
 * apart from the network calls so they are tested directly.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const backupFormat = "projectflare-backup";
export const backupFormatVersion = 1;

export type BackupTableEntry = { name: string; count: number; columns: string[]; file: string; sha256: string };
export type BackupFileEntry = { key: string; size: number; contentType: string | null; sha256: string; path: string };
export type BackupManifest = {
  format: typeof backupFormat;
  formatVersion: number;
  createdAt: string;
  source: { version: string; build: string | null; dialect: string; migration: string | null };
  tables: BackupTableEntry[];
  files: { count: number; bytes: number; index: string; sha256: string };
  excluded: string[];
};

export const sha256 = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex");

/** One JSON line per row, in the order they came. */
export const toJsonLines = (rows: unknown[]) => rows.map((row) => `${JSON.stringify(row)}\n`).join("");

export function fromJsonLines<T>(text: string): T[] {
  return text
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as T);
}

/** Pages to send: at most `maxRows` rows and about `maxBytes` of JSON each (a single larger row goes alone). */
export function chunkRows<T>(rows: T[], maxRows = 200, maxBytes = 4 * 1024 * 1024): T[][] {
  const chunks: T[][] = [];
  let current: T[] = [];
  let size = 0;
  for (const row of rows) {
    const bytes = Buffer.byteLength(JSON.stringify(row));
    if (current.length && (current.length >= maxRows || size + bytes > maxBytes)) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(row);
    size += bytes;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

/** A path inside the folder: no absolute paths or "..", so a manifest cannot point outside it. */
const insideFolder = (path: string) => /^[A-Za-z0-9_][A-Za-z0-9_./-]*$/.test(path) && !path.split("/").includes("..");

/** Reads the folder's manifest and checks every table file and file against its count and checksum. */
export function verifyBackup(folder: string): { manifest: BackupManifest | null; problems: string[] } {
  const problems: string[] = [];
  const manifestPath = join(folder, "manifest.json");
  // The manifest is written last: without it the export did not finish.
  if (!existsSync(manifestPath)) return { manifest: null, problems: ["manifest.json is missing (unfinished export?)"] };
  let manifest: BackupManifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as BackupManifest;
  } catch {
    return { manifest: null, problems: ["manifest.json is not JSON"] };
  }
  if (manifest.format !== backupFormat) problems.push(`format is ${String(manifest.format)}, not ${backupFormat}`);
  if (manifest.formatVersion !== backupFormatVersion) {
    problems.push(
      `format version ${String(manifest.formatVersion)} is not supported (expected ${backupFormatVersion})`,
    );
  }
  for (const table of manifest.tables ?? []) {
    if (!insideFolder(table.file)) {
      problems.push(`${table.name}: bad file path`);
      continue;
    }
    const path = join(folder, table.file);
    if (!existsSync(path)) {
      problems.push(`${table.name}: ${table.file} is missing`);
      continue;
    }
    const text = readFileSync(path);
    if (sha256(text) !== table.sha256) problems.push(`${table.name}: checksum differs`);
    const rows = fromJsonLines(text.toString("utf8")).length;
    if (rows !== table.count) problems.push(`${table.name}: ${rows} rows, the manifest says ${table.count}`);
  }
  const indexPath = manifest.files?.index;
  if (!indexPath || !insideFolder(indexPath) || !existsSync(join(folder, indexPath))) {
    problems.push("the files index is missing");
    return { manifest, problems };
  }
  const indexText = readFileSync(join(folder, indexPath));
  if (sha256(indexText) !== manifest.files.sha256) problems.push("files index: checksum differs");
  const files = fromJsonLines<BackupFileEntry>(indexText.toString("utf8"));
  if (files.length !== manifest.files.count) {
    problems.push(`files: ${files.length} in the index, the manifest says ${manifest.files.count}`);
  }
  for (const file of files) {
    if (!insideFolder(file.path) || !existsSync(join(folder, file.path))) {
      problems.push(`file ${file.key}: missing`);
      continue;
    }
    const bytes = readFileSync(join(folder, file.path));
    if (bytes.length !== file.size || sha256(bytes) !== file.sha256)
      problems.push(`file ${file.key}: checksum differs`);
  }
  return { manifest, problems };
}

/** Retries a call that failed on the way or with a 5xx answer: every backup and restore call is safe to repeat. */
export async function withRetries<T>(work: () => Promise<T>, attempts = 4, wait = (n: number) => 1000 * 2 ** n) {
  let last: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      last = error;
      if ((error as { retry?: boolean }).retry === false) break;
      if (attempt < attempts - 1) await new Promise((resolve) => setTimeout(resolve, wait(attempt)));
    }
  }
  throw last;
}
