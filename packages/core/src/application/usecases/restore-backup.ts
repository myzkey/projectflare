/**
 * Restoring a backup into an instance (docs/backup.md): it begins only on an instance nobody used, resumes by its id,
 * takes the backup's rows and files page by page (sending one again changes nothing) and is done once what is there
 * matches the backup's manifest. Until then nobody signs in (sign-in.ts).
 */
import {
  backupTable,
  checkBackupManifest,
  checkBackupRows,
  linksOf,
  parseBackupFileKey,
  parseRestoreId,
  restoreDifferences,
  withNewerColumns,
  withoutLinks,
} from "../../domain/backup";
import { ApplicationError } from "../../domain/errors";
import type { RestorePorts } from "../../ports/backup";

/**
 * Whether nobody has used the instance: no one signed in (the first sign-in makes a member) and no file stored. Its
 * rows are then only what the migrations put there (the default workspace, and on D1 an example project).
 */
async function isUnused(ports: RestorePorts) {
  return !(await ports.content.hasMember()) && (await ports.content.fileCount()) === 0;
}

async function requireRestore(id: unknown, ports: RestorePorts) {
  const run = typeof id === "string" ? await ports.restores.find(id) : null;
  if (run?.status !== "in_progress") throw new ApplicationError("restore_not_started", 409);
  return run;
}

/**
 * Starts a restore into an empty (unused) instance, or resumes the one with this id. Anything else (an instance
 * someone used, another restore, one finished) is refused before a row is written.
 */
export async function beginRestoreUseCase(id: unknown, manifestValue: unknown, ports: RestorePorts) {
  const restoreId = parseRestoreId(id);
  const manifest = checkBackupManifest(manifestValue, ports.content.table);
  const existing = await ports.restores.find(restoreId);
  if (existing?.status === "in_progress") return { restoreId, resumed: true };
  if (existing) throw new ApplicationError("restore_finished", 409);
  const other = await ports.restores.inProgress();
  if (other) throw new ApplicationError("restore_in_progress", 409, { restoreId: other });
  if (!(await isUnused(ports))) throw new ApplicationError("instance_not_empty", 409);
  // The example rows of the new instance go, so the backup's rows are the only ones.
  await ports.content.clear();
  await ports.restores.start(restoreId, manifest, ports.clock.now());
  return { restoreId, resumed: false };
}

/** Adds a page of a table's rows, their links into the same table left null; a row already there stays. */
export async function restoreRowsUseCase(id: unknown, name: string, rows: unknown, ports: RestorePorts) {
  await requireRestore(id, ports);
  const table = backupTable(name, ports.content.table);
  const values = checkBackupRows(table, rows).map((row) => withoutLinks(table, withNewerColumns(table, row)));
  await ports.content.insertRows(table.name, values);
  return { table: name, received: values.length };
}

/** Sets the columns that point into the same table, once all of its rows are in. */
export async function restoreLinksUseCase(id: unknown, name: string, rows: unknown, ports: RestorePorts) {
  await requireRestore(id, ports);
  const table = backupTable(name, ports.content.table);
  if (!table.links.length) return { table: name, linked: 0 };
  const updates = checkBackupRows(table, rows).flatMap((row) => linksOf(table, row) ?? []);
  if (updates.length) await ports.content.setLinks(table.name, updates);
  return { table: name, linked: updates.length };
}

/** Stores one file of the backup (again, if it was stored before). */
export async function restoreFileUseCase(
  id: unknown,
  key: string | null,
  file: { contentType: string | null; read(): Promise<ArrayBuffer> },
  ports: RestorePorts,
) {
  await requireRestore(id, ports);
  if (!ports.files) throw new ApplicationError("files_not_configured", 503);
  const fileKey = parseBackupFileKey(key);
  await ports.files.put(fileKey, await file.read(), file.contentType);
  return { key: fileKey };
}

/** Compares what was restored with the backup's manifest, and closes the restore when everything is there. */
export async function finishRestoreUseCase(id: unknown, ports: RestorePorts) {
  const run = await requireRestore(id, ports);
  const tables = new Map<string, number>();
  for (const table of run.manifest.tables) tables.set(table.name, await ports.content.countRows(table.name));
  const files = await ports.content.fileCount();
  const differences = restoreDifferences(run.manifest, { tables, files });
  if (differences.length) throw new ApplicationError("restore_incomplete", 409, { differences });
  await ports.restores.finish(run.id, ports.clock.now());
  return { restoreId: run.id, status: "done", tables: run.manifest.tables.length, files };
}
