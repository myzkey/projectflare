/**
 * Backups of an instance's content and their restore (docs/backup.md). The rows go through Kysely, so a backup of a
 * D1 instance restores into PostgreSQL and the other way round. Credentials and what belongs to the instance itself
 * (its deployments, limits, claims) are never exported.
 */
import {
  backupFormat,
  backupFormatVersion,
  backupPageSize,
  type BackupManifest,
  type BackupTableShape,
  isInstanceFile,
} from "@projectflare/core/domain/backup";
import { ApplicationError } from "@projectflare/core/domain/errors";
import type { RestorePorts } from "@projectflare/core/ports/backup";
import type { Env } from "../../cloudflare/env";
import { systemClock } from "../../clock";
import { database, type Database } from "../database";
import { tableColumns } from "../schema";
import { latestMigration } from "../schema-status";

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
  { name: "custom_emojis", key: ["id"] },
  // AI Activity (#91): sessions before their activities.
  { name: "ai_sessions", key: ["id"] },
  { name: "ai_activities", key: ["id"] },
  { name: "ai_activity_task_links", key: ["activity_id", "task_id"] },
  { name: "project_ai_activity_settings", key: ["project_id"] },
  { name: "ai_session_deletions", key: ["project_id", "actor_user_id", "client_session_id"] },
  { name: "task_comments", key: ["id"] },
  { name: "task_comment_reactions", key: ["comment_id", "user_id", "content"] },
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
  access_settings: "not read any more: the Access application is named by the Worker's variables",
  system_updates: "the old instance's updates",
  system_deployments: "the old instance's deployments",
  system_release_checks: "the old instance's release checks",
  system_provisioning: "the new instance is provisioned by its control plane",
  instance_settings: "the new instance's limits and state are its own",
  instance_identity: "the new instance's claim",
  instance_version_report: "the new instance's own choice and report id: a copy never reports as the old one",
  instance_operation_lock: "the new instance's operations",
  instance_restores: "the new instance's restores",
};

const tableOf = (name: string) => {
  const table = backupTables.find((candidate) => candidate.name === name);
  if (!table) throw new ApplicationError("unknown_backup_table", 400, { table: name });
  return table;
};

/** The table as core's restore rules see it (restore-backup.ts), or null. */
const shapeOf = (name: string): BackupTableShape | null => {
  const table = backupTables.find((candidate) => candidate.name === name);
  return table
    ? { name: table.name, columns: tableColumns[table.name], key: table.key, links: table.links ?? [] }
    : null;
};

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
      if (isInstanceFile(object.key)) continue;
      count += 1;
      bytes += object.size;
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return { count, bytes };
}

/**
 * Backing up the whole instance (docs/backup.md), for its HTTP routes: a copy of every table and file. No domain
 * rules: rows go out as they are stored.
 */
export function createBackupRepository(env: Env) {
  return {
    manifest: () => backupManifest(env),
    rows: (name: string, offset: number) => backupRows(env, name, offset),
    files: (cursor: string | undefined) => backupFiles(env, cursor),
  };
}

/** What the instance holds now: the counts a backup is checked against. */
async function backupManifest(env: Env) {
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

/** One page of a table, in key order, with credentials cleared. */
async function backupRows(env: Env, name: string, offset: number) {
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
async function backupFiles(env: Env, cursor: string | undefined) {
  if (!env.FILES) return { files: [], next: null };
  const page = await env.FILES.list({ cursor, limit: 500, include: ["httpMetadata"] } as R2ListOptions);
  return {
    files: page.objects
      .filter((object) => !isInstanceFile(object.key))
      .map((object) => ({
        key: object.key,
        size: object.size,
        contentType: object.httpMetadata?.contentType ?? null,
      })),
    next: page.truncated ? page.cursor : null,
  };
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

/**
 * Restoring a backup into the instance (restore-backup.ts): the restores, the tables' rows as they are stored (one
 * statement a row: D1 binds at most 100 parameters to one) and the bucket. The database is opened when first used: a
 * refusal of what was sent needs none.
 */
export function createRestorePorts(env: Env): RestorePorts {
  const files = env.FILES;
  const restores = () => database(env).db.selectFrom("instance_restores");
  return {
    restores: {
      find: async (id) => {
        const run = await restores().selectAll().where("id", "=", id).executeTakeFirst();
        if (!run) return null;
        return { id: run.id, status: run.status, manifest: JSON.parse(run.manifest_json) as BackupManifest };
      },
      inProgress: async () =>
        (await restores().select("id").where("status", "=", "in_progress").executeTakeFirst())?.id ?? null,
      start: async (id, manifest, startedAt) => {
        await database(env)
          .db.insertInto("instance_restores")
          .values({
            id,
            status: "in_progress",
            manifest_json: JSON.stringify(manifest),
            started_at: startedAt,
            finished_at: null,
          })
          .execute();
      },
      finish: async (id, finishedAt) => {
        await database(env)
          .db.updateTable("instance_restores")
          .set({ status: "done", finished_at: finishedAt })
          .where("id", "=", id)
          .execute();
      },
    },
    content: {
      table: shapeOf,
      hasMember: async () => {
        const { db } = database(env);
        return Boolean(await db.selectFrom("workspace_members").select("user_id").limit(1).executeTakeFirst());
      },
      clear: async () => {
        // References last.
        const { db, batch } = database(env);
        await batch([...backupTables].reverse().map((table) => db.deleteFrom(table.name)));
      },
      countRows: (table) => countRows(env, table as TableName),
      insertRows: async (table, rows) => {
        const { db, batch } = database(env);
        const key = shapeOf(table)?.key ?? [];
        await batch(
          rows.map((row) =>
            db
              .insertInto(table as TableName)
              .values(row as never)
              .onConflict((oc) => oc.columns(key as never).doNothing()),
          ),
        );
      },
      setLinks: async (table, rows) => {
        const { db, batch } = database(env);
        await batch(
          rows.map(({ key, links }) => {
            let query = db.updateTable(table as TableName).set(links as never);
            for (const [column, value] of Object.entries(key)) {
              query = query.where(column as never, "=", value as never);
            }
            return query;
          }),
        );
      },
      fileCount: async () => (await bucketTotals(env)).count,
    },
    files: files
      ? {
          put: async (key, body, contentType) => {
            await files.put(key, body, contentType ? { httpMetadata: { contentType } } : {});
          },
        }
      : null,
    clock: systemClock,
  };
}
