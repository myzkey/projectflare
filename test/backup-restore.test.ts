import { afterEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import {
  backupTables,
  excludedTables,
} from "../packages/cloudflare/src/infrastructure/database/repositories/backup-repository";
import { forgetInstanceSettings } from "../packages/cloudflare/src/infrastructure/database/repositories/instance-settings-repository";
import { tableColumns } from "../packages/cloudflare/src/infrastructure/database/schema";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync } from "node:fs";

const secret = "backup-secret-value";

/** An R2 bucket in memory with what backups use: list, get, put. */
function memoryBucket() {
  const objects = new Map<string, { bytes: Uint8Array; contentType?: string }>();
  const binding = {
    async put(key: string, body: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }) {
      objects.set(key, { bytes: new Uint8Array(body), contentType: options?.httpMetadata?.contentType });
    },
    async get(key: string) {
      const object = objects.get(key);
      return object
        ? {
            body: new Blob([object.bytes as BlobPart]).stream(),
            size: object.bytes.length,
            httpMetadata: { contentType: object.contentType },
          }
        : null;
    },
    async list() {
      return {
        objects: [...objects].map(([key, object]) => ({
          key,
          size: object.bytes.length,
          httpMetadata: { contentType: object.contentType },
        })),
        truncated: false,
      };
    },
    async delete(key: string) {
      objects.delete(key);
    },
  };
  return { objects, binding: binding as unknown as R2Bucket };
}

type Instance = { db: TestDatabase; env: Env; bucket: ReturnType<typeof memoryBucket> };
const opened: TestDatabase[] = [];

async function instance(dialect: (typeof testDialects)[number], overrides: Partial<Env> = {}): Promise<Instance> {
  const bucket = memoryBucket();
  const db = await createTestDatabase(dialect, { FILES: bucket.binding, PROVISIONING_SECRET: secret, ...overrides });
  opened.push(db);
  return { db, env: db.env, bucket };
}

const call = async (env: Env, method: string, path: string, body?: unknown, key = secret) => {
  const response = await worker.fetch(
    new Request(`http://pf.test${path}`, {
      method,
      headers: {
        authorization: `Bearer ${key}`,
        ...(body instanceof Uint8Array ? { "content-type": "image/png" } : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : body instanceof Uint8Array ? (body as BodyInit) : JSON.stringify(body),
    }),
    env,
  );
  return {
    status: response.status,
    response,
    body: (await response
      .clone()
      .json()
      .catch(() => null)) as any,
  };
};

async function seed(source: Instance) {
  const signIn = await worker.fetch(
    new Request("http://pf.test/api/me", { headers: { "CF-Access-Authenticated-User-Email": "owner@example.com" } }),
    source.env,
  );
  if (signIn.status !== 200) throw new Error("sign-in failed");
  await source.db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug) VALUES ('p1', 'ws_demo', 'Plan', 'plan');
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES ('todo', 'p1', 'Todo', '#64748b', 1, 0, 0);
    INSERT INTO tasks (id, project_id, title, status) VALUES ('b_parent', 'p1', 'Parent', 'todo');
    INSERT INTO tasks (id, project_id, title, status, parent_task_id) VALUES ('a_child', 'p1', 'Child', 'todo', 'b_parent');
    INSERT INTO wiki_pages (id, project_id, title, slug, body_markdown) VALUES ('w_top', 'p1', 'Top', 'top', '# Top');
    INSERT INTO wiki_pages (id, project_id, title, slug, body_markdown, parent_page_id) VALUES ('a_sub', 'p1', 'Sub', 'sub', 'Sub', 'w_top');
    INSERT INTO attachments (id, workspace_id, project_id, object_key, filename, content_type, byte_size, attachable_type, attachable_id)
      VALUES ('att1', 'ws_demo', 'p1', 'attachments/att1/x.png', 'x.png', 'image/png', 3, 'task', 'a_child');
    INSERT INTO github_integrations (id, workspace_id, installation_id, webhook_secret_hash) VALUES ('gh1', 'ws_demo', '42', 'hash-of-secret');
    INSERT INTO installed_plugins (workspace_id, plugin_id, version, capabilities_json, settings_json) VALUES ('ws_demo', 'plg', '1.0.0', '[]', '{"apiKey":"k"}');
    INSERT INTO api_tokens (id, workspace_id, user_id, name, token_hash, token_prefix, access_level, expires_at)
      SELECT 'tok1', 'ws_demo', id, 'CI', 'token-hash', 'pf_abc', 'write', '2099-01-01T00:00:00Z' FROM users WHERE email = 'owner@example.com';
    INSERT INTO notification_channels (id, project_id, name, channel_type, target_url) VALUES ('nc1', 'p1', 'Chat', 'slack', 'https://hooks.example.com/secret');
  `);
  await source.bucket.binding.put("attachments/att1/x.png", new Uint8Array([1, 2, 3]).buffer, {
    httpMetadata: { contentType: "image/png" },
  });
  await source.bucket.binding.put(".projectflare/instance.json", new TextEncoder().encode("{}").buffer);
}

async function setReadOnly(source: Instance) {
  await source.db.exec(
    "INSERT INTO instance_settings (id, limits_json, state) VALUES ('instance', '{}', 'read_only') ON CONFLICT (id) DO UPDATE SET state = 'read_only'",
  );
  forgetInstanceSettings(source.env);
}

/** What the backup script does: the manifest, every table page by page, every file. */
async function exportAll(env: Env) {
  const answer = await call(env, "GET", "/api/system/backup/manifest");
  if (answer.status !== 200) throw new Error(`manifest: ${answer.status} ${JSON.stringify(answer.body)}`);
  const manifest = answer.body;
  const tables: Record<string, Record<string, unknown>[]> = {};
  for (const table of manifest.tables) {
    tables[table.name] = [];
    for (let offset: number | null = 0; offset !== null;) {
      const page: { rows: Record<string, unknown>[]; next: number | null } = (
        await call(env, "GET", `/api/system/backup/tables/${table.name}?offset=${offset}`)
      ).body;
      tables[table.name]?.push(...page.rows);
      offset = page.next;
    }
  }
  const listed = (await call(env, "GET", "/api/system/backup/files")).body.files as {
    key: string;
    contentType: string;
  }[];
  const files = [];
  for (const file of listed) {
    const response = (await call(env, "GET", `/api/system/backup/file?key=${encodeURIComponent(file.key)}`)).response;
    files.push({ ...file, bytes: new Uint8Array(await response.arrayBuffer()) });
  }
  return { manifest, tables, files };
}

async function restoreAll(env: Env, backup: Awaited<ReturnType<typeof exportAll>>, restoreId = "restore_0001") {
  expect((await call(env, "POST", "/api/system/restore/begin", { restoreId, manifest: backup.manifest })).status).toBe(
    200,
  );
  for (const table of backup.manifest.tables) {
    const rows = backup.tables[table.name] ?? [];
    if (!rows.length) continue;
    const sent = await call(env, "POST", `/api/system/restore/tables/${table.name}`, { restoreId, rows });
    expect(sent.status, `${table.name}: ${JSON.stringify(sent.body)}`).toBe(200);
  }
  for (const table of backup.manifest.tables) {
    const rows = backup.tables[table.name] ?? [];
    if (!rows.length) continue;
    const sent = await call(env, "POST", `/api/system/restore/links/${table.name}`, { restoreId, rows });
    expect(sent.status, `${table.name}: ${JSON.stringify(sent.body)}`).toBe(200);
  }
  for (const file of backup.files) {
    const path = `/api/system/restore/file?restoreId=${restoreId}&key=${encodeURIComponent(file.key)}`;
    expect((await call(env, "PUT", path, file.bytes)).status).toBe(200);
  }
  return call(env, "POST", "/api/system/restore/finish", { restoreId });
}

afterEach(() => {
  opened.length = 0;
});

describe("what a backup holds", () => {
  it("names every table: backed up in an order where references come first, or left out with a reason", () => {
    const all = Object.keys(tableColumns).sort();
    const listed = [...backupTables.map((table) => table.name), ...Object.keys(excludedTables)].sort();
    expect(listed).toEqual(all);

    const sqlite = new DatabaseSync(":memory:");
    for (const file of readdirSync("migrations")
      .filter((name) => name.endsWith(".sql"))
      .sort()) {
      sqlite.exec(`BEGIN; ${readFileSync(`migrations/${file}`, "utf8")}; COMMIT;`);
    }
    const position = new Map(backupTables.map((table, index) => [table.name as string, index]));
    for (const table of backupTables) {
      const references = sqlite.prepare(`PRAGMA foreign_key_list("${table.name}")`).all() as {
        table: string;
        from: string;
      }[];
      const key = (sqlite.prepare(`PRAGMA table_info("${table.name}")`).all() as { name: string; pk: number }[])
        .filter((column) => column.pk)
        .sort((a, b) => a.pk - b.pk)
        .map((column) => column.name);
      expect(table.key, table.name).toEqual(key);
      const own = references.filter((reference) => reference.table === table.name).map((reference) => reference.from);
      expect(table.links ?? [], table.name).toEqual(own);
      // A reference to a table left out must be one a restore can leave empty; the others come first.
      const earlier = references
        .filter((reference) => reference.table !== table.name && position.has(reference.table))
        .filter((reference) => (position.get(reference.table) as number) > (position.get(table.name) as number))
        .map((reference) => reference.table);
      expect(earlier, `${table.name} is restored before what it references`).toEqual([]);
    }
  });
});

describe.each(testDialects)("backup and restore from %s", (dialect) => {
  it("answers only with the secret, and exports only a read-only instance", async () => {
    const none = await instance(dialect, { PROVISIONING_SECRET: undefined });
    expect((await call(none.env, "GET", "/api/system/backup/manifest")).status).toBe(404);
    const source = await instance(dialect);
    await seed(source);
    expect((await call(source.env, "GET", "/api/system/backup/manifest", undefined, "wrong")).status).toBe(401);
    const active = await call(source.env, "GET", "/api/system/backup/manifest");
    expect(active).toMatchObject({ status: 409, body: { error: "instance_not_read_only" } });
  });

  it.each(testDialects)("restores into an empty instance on %s, without credentials", async (target) => {
    const source = await instance(dialect);
    await seed(source);
    await setReadOnly(source);
    const backup = await exportAll(source.env);
    expect(backup.manifest).toMatchObject({
      format: "projectflare-backup",
      formatVersion: 1,
      source: { dialect: dialect === "d1" ? "sqlite" : "postgres" },
      files: { count: 1, bytes: 3 },
    });
    const sourceTasks = await source.db.all<{ n: number | string }>("SELECT COUNT(*) AS n FROM tasks");
    expect(backup.manifest.tables.find((table: { name: string }) => table.name === "tasks")).toMatchObject({
      count: Number(sourceTasks[0]?.n),
    });
    const text = JSON.stringify(backup);
    for (const credential of ["hash-of-secret", "token-hash", "apiKey", "hooks.example.com"])
      expect(text).not.toContain(credential);

    const restored = await instance(target);
    const finished = await restoreAll(restored.env, backup);
    expect(finished).toMatchObject({ status: 200, body: { status: "done", files: 1 } });
    const rows = (sql: string) => restored.db.all<Record<string, unknown>>(sql);
    await expect(
      rows("SELECT id, parent_task_id FROM tasks WHERE id IN ('a_child', 'b_parent') ORDER BY id"),
    ).resolves.toEqual([
      { id: "a_child", parent_task_id: "b_parent" },
      { id: "b_parent", parent_task_id: null },
    ]);
    // Every row of the backup is there, and nothing else (the new instance's example rows are gone).
    for (const table of backup.manifest.tables as { name: string; count: number }[]) {
      const [counted] = await rows(`SELECT COUNT(*) AS n FROM ${table.name}`);
      expect(Number(counted?.n), table.name).toBe(table.count);
    }
    await expect(rows("SELECT parent_page_id FROM wiki_pages WHERE id = 'a_sub'")).resolves.toEqual([
      { parent_page_id: "w_top" },
    ]);
    await expect(rows("SELECT webhook_secret_hash FROM github_integrations WHERE id = 'gh1'")).resolves.toEqual([
      { webhook_secret_hash: null },
    ]);
    await expect(rows("SELECT settings_json FROM installed_plugins WHERE plugin_id = 'plg'")).resolves.toEqual([
      { settings_json: null },
    ]);
    // Credentials of the old instance are not there: its tokens and links no longer work.
    for (const table of ["api_tokens", "notification_channels", "workspace_invitations"]) {
      const [counted] = await rows(`SELECT COUNT(*) AS n FROM ${table}`);
      expect(Number(counted?.n)).toBe(0);
    }
    expect(restored.bucket.objects.get("attachments/att1/x.png")).toEqual({
      bytes: new Uint8Array([1, 2, 3]),
      contentType: "image/png",
    });
    expect(restored.bucket.objects.has(".projectflare/instance.json")).toBe(false);
    // A finished restore cannot be started again, and the instance now has content.
    const again = await call(restored.env, "POST", "/api/system/restore/begin", {
      restoreId: "restore_0001",
      manifest: backup.manifest,
    });
    expect(again.body).toMatchObject({ error: "restore_finished" });
  });

  it("refuses an instance with content, resumes its own restore and reports what is missing", async () => {
    const source = await instance(dialect);
    await seed(source);
    await setReadOnly(source);
    const backup = await exportAll(source.env);
    const intoItself = await call(source.env, "POST", "/api/system/restore/begin", {
      restoreId: "restore_0001",
      manifest: backup.manifest,
    });
    expect(intoItself).toMatchObject({ status: 409, body: { error: "instance_not_empty" } });

    const target = await instance(dialect);
    const begin = (restoreId: string) =>
      call(target.env, "POST", "/api/system/restore/begin", { restoreId, manifest: backup.manifest });
    expect((await begin("restore_0001")).body).toEqual({ restoreId: "restore_0001", resumed: false });
    expect((await begin("restore_0001")).body).toEqual({ restoreId: "restore_0001", resumed: true });
    expect((await begin("restore_0002")).body).toMatchObject({ error: "restore_in_progress" });

    const users = backup.tables.users ?? [];
    const sendUsers = () =>
      call(target.env, "POST", "/api/system/restore/tables/users", { restoreId: "restore_0001", rows: users });
    await sendUsers();
    await sendUsers();
    const [counted] = await target.db.all<{ n: number | string }>("SELECT COUNT(*) AS n FROM users");
    expect(Number(counted?.n)).toBe(users.length);
    const newer = await call(target.env, "POST", "/api/system/restore/tables/users", {
      restoreId: "restore_0001",
      rows: [{ ...users[0], favorite_color: "blue" }],
    });
    expect(newer).toMatchObject({ status: 409, body: { error: "backup_from_newer_version" } });
    const unknownTable = await call(target.env, "POST", "/api/system/restore/tables/api_tokens", {
      restoreId: "restore_0001",
      rows: [],
    });
    expect(unknownTable.status).toBe(400);
    const early = await call(target.env, "POST", "/api/system/restore/finish", { restoreId: "restore_0001" });
    expect(early).toMatchObject({ status: 409, body: { error: "restore_incomplete" } });
    expect(early.body.differences).toContainEqual(expect.objectContaining({ name: "tasks", restored: 0 }));
    const withoutRestore = await call(target.env, "POST", "/api/system/restore/tables/users", {
      restoreId: "restore_9999",
      rows: users,
    });
    expect(withoutRestore.body).toMatchObject({ error: "restore_not_started" });
    // Resuming finishes it.
    expect((await restoreAll(target.env, backup)).body).toMatchObject({ status: "done" });
  });
});
