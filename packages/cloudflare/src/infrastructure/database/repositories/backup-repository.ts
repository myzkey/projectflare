/**
 * Backups of an instance's content and their restore (docs/backup.md). The rows go through Kysely, so a backup of a
 * D1 instance restores into PostgreSQL and the other way round. Credentials and what belongs to the instance itself
 * (its deployments, limits, claims) are never exported.
 */
import { ApplicationError } from "@projectflare/core/domain/errors";
import type { Env } from "../../cloudflare/env";
import { database, type Database } from "../database";
import { tableColumns } from "../schema";
import { latestMigration } from "../schema-status";

export const backupFormat = "projectflare-backup";
export const backupFormatVersion = 1;

type TableName = keyof Database;
type BackupTable = {
  name: TableName;
  /** The primary key: the order rows are read in. */
  key: string[];
  /** Columns that point to the same table: restored as null first, then set once every row is in. */
  links?: string[];
  /** Columns that may hold a credential: exported as null. */
  cleared?: string[];
};

/** What a backup holds, in an order where every row's references come before it. */
export const backupTables: BackupTable[] = [
  { name: "users", key: ["id"] },
  { name: "workspaces", key: ["id"] },
  // The sign-in identities (managed mode): without them, the same people could not sign in to their accounts.
  { name: "user_identities", key: ["issuer", "subject"] },
  { name: "workspace_members", key: ["workspace_id", "user_id"] },
  { name: "projects", key: ["id"] },
  { name: "project_members", key: ["project_id", "user_id"] },
  { name: "task_statuses", key: ["project_id", "id"] },
  { name: "task_categories", key: ["id"] },
  { name: "task_milestones", key: ["id"] },
  { name: "task_labels", key: ["id"] },
  { name: "tasks", key: ["id"], links: ["parent_task_id"] },
  { name: "task_label_assignments", key: ["task_id", "label_id"] },
  { name: "task_dependencies", key: ["task_id", "depends_on_task_id"] },
  { name: "task_comments", key: ["id"] },
  { name: "task_events", key: ["id"] },
  { name: "task_templates", key: ["id"] },
  { name: "task_recurrences", key: ["id"] },
  { name: "task_recurrence_runs", key: ["id"] },
  { name: "wiki_pages", key: ["id"], links: ["parent_page_id"] },
  { name: "wiki_revisions", key: ["id"] },
  { name: "attachments", key: ["id"] },
  { name: "saved_views", key: ["id"] },
  { name: "notifications", key: ["id"] },
  { name: "inbox_notifications", key: ["id"] },
  { name: "announcements", key: ["id"] },
  { name: "announcement_reads", key: ["workspace_id", "user_id", "item_id"] },
  { name: "audit_logs", key: ["id"] },
  { name: "automation_rules", key: ["id"] },
  { name: "automation_runs", key: ["id"] },
  { name: "automation_action_runs", key: ["run_id", "action_index"] },
  // An organization's webhook secret, like a webhook endpoint's, does not work after a restore: make a new one.
  {
    name: "github_integrations",
    key: ["id"],
    cleared: ["webhook_secret_hash", "webhook_secret_nonce", "webhook_secret_created_at"],
  },
  { name: "github_repositories", key: ["id"] },
  { name: "github_issue_links", key: ["project_id", "issue_url"] },
  // Plugin settings may hold what a plugin was given to sign in elsewhere.
  { name: "installed_plugins", key: ["workspace_id", "plugin_id"], cleared: ["settings_json"] },
];

/** Tables a backup leaves out, and why (a test checks every table is in one list or the other). */
export const excludedTables: Partial<Record<TableName, string>> = {
  api_tokens: "credentials: tokens of the old instance must not work after a restore",
  workspace_invitations: "credentials: invitation links",
  webhook_endpoints: "credentials: each endpoint's secret; create the endpoints again",
  webhook_events: "deliveries to endpoints that are not restored",
  notification_channels: "credentials: their URLs (chat webhooks) grant posting",
  plugin_kv: "a plugin's own storage, which may hold credentials",
  plugin_events: "a plugin's delivery log",
  outbox_messages: "deliveries in flight: replaying them would notify again",
  automation_budgets: "counts for automation chains in flight, kept a week",
  automation_overdue_checks:
    "which overdue tasks the cron already sent: sent again once after a restore, the runs keep them once",
  queue_failures: "the old instance's failed deliveries",
  access_settings: "the old instance's Cloudflare Access application",
  system_updates: "the old instance's updates",
  system_deployments: "the old instance's deployments",
  system_release_checks: "the old instance's release checks",
  system_provisioning: "the new instance is provisioned by its control plane",
  instance_settings: "the new instance's limits and state are its own",
  instance_identity: "the new instance's claim",
  instance_operation_lock: "the new instance's operations",
  instance_restores: "the new instance's restores",
};

const tableOf = (name: string) => {
  const table = backupTables.find((candidate) => candidate.name === name);
  if (!table) throw new ApplicationError("unknown_backup_table", 400, { table: name });
  return table;
};

/** Files of the instance's bucket that belong to the instance and not to its content. */
const ownObject = (key: string) => key.startsWith(".projectflare/");

async function countRows(env: Env, table: TableName) {
  const { db } = database(env);
  const row = await db
    .selectFrom(table)
    .select((eb) => eb.fn.countAll<number | string>().as("n"))
    .executeTakeFirst();
  return Number(row?.n ?? 0);
}

async function bucketTotals(env: Env) {
  let count = 0;
  let bytes = 0;
  let cursor: string | undefined;
  if (!env.FILES) return { count, bytes };
  do {
    const page = await env.FILES.list({ cursor, limit: 1000 });
    for (const object of page.objects) {
      if (ownObject(object.key)) continue;
      count += 1;
      bytes += object.size;
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return { count, bytes };
}

/**
 * Backing up and restoring the whole instance (docs/backup.md), for its HTTP routes: a copy of every table and file,
 * and its restore into an empty instance. No domain rules: rows go out and come back as they are stored.
 */
export function createBackupRepository(env: Env) {
  return {
    manifest: () => backupManifest(env),
    rows: (name: string, offset: number) => backupRows(env, name, offset),
    files: (cursor: string | undefined) => backupFiles(env, cursor),
    beginRestore: (id: unknown, manifest: unknown) => beginRestore(env, id, manifest),
    restoreRows: (id: unknown, name: string, rows: unknown) => restoreRows(env, id, name, rows),
    restoreLinks: (id: unknown, name: string, rows: unknown) => restoreLinks(env, id, name, rows),
    restoreFile: (id: unknown, key: string | null, request: Request) => restoreFile(env, id, key, request),
    finishRestore: (id: unknown) => finishRestore(env, id),
  };
}

/** What the instance holds now: the counts a backup is checked against. */
export async function backupManifest(env: Env) {
  const tables = [];
  for (const table of backupTables) {
    tables.push({ name: table.name, count: await countRows(env, table.name), columns: [...tableColumns[table.name]] });
  }
  return {
    format: backupFormat,
    formatVersion: backupFormatVersion,
    createdAt: new Date().toISOString(),
    source: {
      version: env.APP_VERSION ?? "dev",
      build: env.BUILD_ID ?? null,
      dialect: database(env).dialect,
      // Unknown where the migrations are not recorded (a database set up by hand).
      migration: await latestMigration(env).catch(() => null),
    },
    tables,
    files: await bucketTotals(env),
    excluded: Object.keys(excludedTables),
  };
}

export const backupPageSize = 500;

/** One page of a table, in key order, with credentials cleared. */
export async function backupRows(env: Env, name: string, offset: number) {
  const table = tableOf(name);
  const { db } = database(env);
  let query = db.selectFrom(table.name).selectAll();
  for (const column of table.key) query = query.orderBy(column as never);
  const rows = (await query
    .limit(backupPageSize + 1)
    .offset(offset)
    .execute()) as Record<string, unknown>[];
  const page = rows.slice(0, backupPageSize).map((row) => {
    const copy = { ...row };
    for (const column of table.cleared ?? []) copy[column] = null;
    return copy;
  });
  return { rows: page, next: rows.length > backupPageSize ? offset + backupPageSize : null };
}

/** One page of the bucket's objects (keys and sizes). */
export async function backupFiles(env: Env, cursor: string | undefined) {
  if (!env.FILES) return { files: [], next: null };
  const page = await env.FILES.list({ cursor, limit: 500, include: ["httpMetadata"] } as R2ListOptions);
  return {
    files: page.objects
      .filter((object) => !ownObject(object.key))
      .map((object) => ({
        key: object.key,
        size: object.size,
        contentType: object.httpMetadata?.contentType ?? null,
      })),
    next: page.truncated ? page.cursor : null,
  };
}

type BackupManifest = Awaited<ReturnType<typeof backupManifest>>;

function checkManifest(value: unknown): BackupManifest {
  const manifest = value as BackupManifest | null;
  if (manifest?.format !== backupFormat) throw new ApplicationError("invalid_backup", 400, { field: "format" });
  if (manifest.formatVersion !== backupFormatVersion) {
    throw new ApplicationError("unsupported_backup_version", 400, { formatVersion: manifest.formatVersion });
  }
  if (!Array.isArray(manifest.tables)) throw new ApplicationError("invalid_backup", 400, { field: "tables" });
  for (const table of manifest.tables) {
    tableOf(table.name);
    // A backup of a newer version has columns this one does not know: restore it into that version.
    const known = new Set<string>(tableColumns[table.name]);
    const unknown = (table.columns ?? []).filter((column) => !known.has(column));
    if (unknown.length) throw new ApplicationError("backup_from_newer_version", 409, { table: table.name, unknown });
  }
  return manifest;
}

/**
 * Whether nobody has used the instance: no one signed in (the first sign-in makes a member) and no file stored. Its
 * rows are then only what the migrations put there (the default workspace, and on D1 an example project).
 */
async function isUnused(env: Env) {
  const { db } = database(env);
  const member = await db.selectFrom("workspace_members").select("user_id").limit(1).executeTakeFirst();
  return !member && (await bucketTotals(env)).count === 0;
}

/** Removes the example rows of an unused instance, so the backup's rows are the only ones (references last). */
async function clearExampleRows(env: Env) {
  const { db, batch } = database(env);
  await batch([...backupTables].reverse().map((table) => db.deleteFrom(table.name)));
}

async function restoreRun(env: Env, id: string) {
  const { db } = database(env);
  return db.selectFrom("instance_restores").selectAll().where("id", "=", id).executeTakeFirst();
}

// Databases seen with a member and no restore running: a restore begins only on an instance without members.
const settled = new WeakSet<object>();

/**
 * Whether a restore is running. Sign-in waits for it (as a managed instance waits for provisioning): a row it wrote
 * would make the restore's counts differ, and a first owner would take the restored organization.
 */
export async function restoreInProgress(env: Env): Promise<boolean> {
  const key = (env.SQL ?? env.DB ?? env) as object;
  if (settled.has(key)) return false;
  const { db } = database(env);
  const running = await db
    .selectFrom("instance_restores")
    .select("id")
    .where("status", "=", "in_progress")
    .executeTakeFirst();
  if (running) return true;
  if (await db.selectFrom("workspace_members").select("user_id").limit(1).executeTakeFirst()) settled.add(key);
  return false;
}

const restoreIdPattern = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * Starts a restore into an empty (unused) instance, or resumes the one with this id. Anything else (an instance
 * someone used, another restore) is refused before a row is written.
 */
export async function beginRestore(env: Env, id: unknown, manifestValue: unknown) {
  if (typeof id !== "string" || !restoreIdPattern.test(id)) throw new ApplicationError("invalid_restore_id", 400);
  const manifest = checkManifest(manifestValue);
  const existing = await restoreRun(env, id);
  if (existing?.status === "in_progress") return { restoreId: id, resumed: true };
  if (existing) throw new ApplicationError("restore_finished", 409);
  const { db } = database(env);
  const other = await db
    .selectFrom("instance_restores")
    .select("id")
    .where("status", "=", "in_progress")
    .executeTakeFirst();
  if (other) throw new ApplicationError("restore_in_progress", 409, { restoreId: other.id });
  if (!(await isUnused(env))) throw new ApplicationError("instance_not_empty", 409);
  await clearExampleRows(env);
  await db
    .insertInto("instance_restores")
    .values({
      id,
      status: "in_progress",
      manifest_json: JSON.stringify(manifest),
      started_at: new Date().toISOString(),
      finished_at: null,
    })
    .execute();
  return { restoreId: id, resumed: false };
}

async function requireRestore(env: Env, id: unknown) {
  const run = typeof id === "string" ? await restoreRun(env, id) : undefined;
  if (run?.status !== "in_progress") throw new ApplicationError("restore_not_started", 409);
  return run;
}

function checkRows(table: BackupTable, rows: unknown) {
  if (!Array.isArray(rows) || rows.length > backupPageSize) {
    throw new ApplicationError("invalid_backup_rows", 400, { max: backupPageSize });
  }
  const known = new Set<string>(tableColumns[table.name]);
  return rows.map((row) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) throw new ApplicationError("invalid_backup_rows", 400);
    const entries = Object.entries(row as Record<string, unknown>);
    const unknown = entries.filter(([column]) => !known.has(column)).map(([column]) => column);
    if (unknown.length) throw new ApplicationError("backup_from_newer_version", 409, { table: table.name, unknown });
    for (const column of table.key) {
      if ((row as Record<string, unknown>)[column] === undefined) {
        throw new ApplicationError("invalid_backup_rows", 400, { missing: column });
      }
    }
    return Object.fromEntries(entries.filter(([, value]) => value === null || typeof value !== "object"));
  });
}

/** Adds a page of rows; a row already there is left as it is, so sending a page again changes nothing. */
export async function restoreRows(env: Env, id: unknown, name: string, rows: unknown) {
  await requireRestore(env, id);
  const table = tableOf(name);
  const { db, batch } = database(env);
  const values = checkRows(table, rows).map((row) => {
    const copy = { ...row };
    for (const column of table.links ?? []) if (column in copy) copy[column] = null;
    return copy;
  });
  // One statement a row: D1 binds at most 100 parameters to one.
  await batch(
    values.map((row) =>
      db
        .insertInto(table.name)
        .values(row as never)
        .onConflict((oc) => oc.columns(table.key as never).doNothing()),
    ),
  );
  return { table: name, received: values.length };
}

/** Sets the columns that point into the same table, once all of its rows are in. */
export async function restoreLinks(env: Env, id: unknown, name: string, rows: unknown) {
  await requireRestore(env, id);
  const table = tableOf(name);
  if (!table.links?.length) return { table: name, linked: 0 };
  const { db, batch } = database(env);
  const queries = checkRows(table, rows).flatMap((row) => {
    const set = Object.fromEntries((table.links ?? []).filter((column) => row[column] != null).map((c) => [c, row[c]]));
    if (!Object.keys(set).length) return [];
    let query = db.updateTable(table.name).set(set as never);
    for (const column of table.key) query = query.where(column as never, "=", row[column] as never);
    return [query];
  });
  if (queries.length) await batch(queries);
  return { table: name, linked: queries.length };
}

/** Stores one file of the backup (again, if it was stored before). */
export async function restoreFile(env: Env, id: unknown, key: string | null, request: Request) {
  await requireRestore(env, id);
  if (!env.FILES) throw new ApplicationError("files_not_configured", 503);
  if (!key || key.length > 1024 || ownObject(key)) throw new ApplicationError("invalid_backup_file", 400);
  const contentType = request.headers.get("content-type");
  await env.FILES.put(key, await request.arrayBuffer(), contentType ? { httpMetadata: { contentType } } : {});
  return { key };
}

/** Compares what was restored with the backup's manifest, and closes the restore when everything is there. */
export async function finishRestore(env: Env, id: unknown) {
  const run = await requireRestore(env, id);
  const manifest = JSON.parse(run.manifest_json) as BackupManifest;
  const differences: { name: string; expected: number; restored: number }[] = [];
  for (const table of manifest.tables) {
    const restored = await countRows(env, table.name);
    if (restored !== table.count) differences.push({ name: table.name, expected: table.count, restored });
  }
  const files = await bucketTotals(env);
  if (files.count !== manifest.files.count) {
    differences.push({ name: "files", expected: manifest.files.count, restored: files.count });
  }
  if (differences.length) throw new ApplicationError("restore_incomplete", 409, { differences });
  const { db } = database(env);
  await db
    .updateTable("instance_restores")
    .set({ status: "done", finished_at: new Date().toISOString() })
    .where("id", "=", run.id)
    .execute();
  return { restoreId: run.id, status: "done", tables: manifest.tables.length, files: files.count };
}
