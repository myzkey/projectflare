/**
 * Checks that an installation of an official release can be updated straight to this checkout (docs/updates.md,
 * "Direct Updates"), on D1 or PostgreSQL:
 *   1. takes the release's own files from its tag (migrations, migrator, demo data) into .wrangler/upgrade/<tag>,
 *   2. makes a database as that release made it: its migrations, applied by wrangler (D1) or by its own migrator
 *      (PostgreSQL), then its demo data (tasks, comments, wiki pages, members, history, settings),
 *   3. notes what is in it, applies this checkout's migrations the way a deploy does (`wrangler d1 migrations apply`,
 *      scripts/db/migrate-postgres.ts), twice: the second run must find nothing to apply,
 *   4. starts this checkout's Worker on that database (scripts/e2e/server.ts with E2E_PREPARED=1) and checks that it
 *      is ready, that every row of before is still there and read by the API, and that tasks, comments and wiki pages
 *      can still be written.
 *
 *   node scripts/upgrade/check.ts --from=v0.0.5 --database=d1
 *   E2E_POSTGRES_URL=postgres://… node scripts/upgrade/check.ts --from=v0.0.5 --database=postgres
 *
 * E2E_PORT and E2E_SKIP_BUILD are those of scripts/e2e/server.ts. The result goes to
 * upgrade-results/<database>-<tag>.json (results.ts), also when the check fails; the exit code is 1 then. No real
 * data and no credentials are used: the databases are local, the Worker runs in `wrangler dev`.
 */
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import pg from "pg";
import { migratePostgres } from "../db/migrate-postgres.ts";
import { e2ePostgresUrl, postgresSql, recreateE2ePostgres } from "../e2e/postgres.ts";
import { type CheckedDatabase, writeResult } from "./results.ts";

const option = (name: string) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const from = option("from") ?? "";
const database = option("database") as CheckedDatabase;
if (!/^v\d+\.\d+\.\d+$/.test(from) || (database !== "d1" && database !== "postgres")) {
  console.error("usage: node scripts/upgrade/check.ts --from=vX.Y.Z --database=d1|postgres");
  process.exit(2);
}

const port = process.env.E2E_PORT ?? "8788";
const base = `http://127.0.0.1:${port}`;
const state = `.wrangler/e2e-${port}`;
const tagDir = `.wrangler/upgrade/${from}`;
// Next to wrangler.toml, as the e2e server's own copy is (and ignored by git as that one is).
const tagConfig = `wrangler.e2e-${port}-upgrade.toml`;
const env: NodeJS.ProcessEnv = { ...process.env, WRANGLER_SEND_METRICS: "false" };
const postgresUrl = e2ePostgresUrl(port);

let step = "start";
const begin = (name: string) => {
  step = name;
  console.log(`upgrade ${from} → candidate on ${database}: ${name}`);
};
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function run(command: string, args: string[], extraEnv: NodeJS.ProcessEnv = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", env: { ...env, ...extraEnv }, maxBuffer: 1 << 28 });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  check(result.status === 0, `\`${command} ${args.join(" ")}\` failed:\n${output.slice(-4000)}`);
  return result.stdout ?? "";
}
const wrangler = (args: string[]) => run("pnpm", ["exec", "wrangler", ...args]);

type Row = Record<string, string | number | null>;

/** Rows of the database under test, whichever it is. */
async function query(sql: string): Promise<Row[]> {
  if (database === "postgres") {
    const client = new pg.Client({ connectionString: postgresUrl });
    await client.connect();
    try {
      return (await client.query(sql)).rows as Row[];
    } finally {
      await client.end();
    }
  }
  const out = wrangler([
    "d1",
    "execute",
    "projectflare",
    "--local",
    `--persist-to=${state}`,
    "--json",
    "--command",
    sql,
  ]);
  return (JSON.parse(out.slice(out.indexOf("["))) as { results: Row[] }[])[0]?.results ?? [];
}

/**
 * The release's demo data in PostgreSQL's words: releases up to v0.0.5 wrote it for D1 only. A statement starts a
 * line with its keyword (a text value may go on over several lines).
 */
function seedForPostgres(sql: string) {
  return sql
    .split(/\n(?=(?:INSERT OR IGNORE INTO|UPDATE|PRAGMA|--) )/)
    .filter((statement) => !statement.startsWith("PRAGMA "))
    .map((statement) =>
      statement
        .trimEnd()
        .replace(/^INSERT OR IGNORE INTO ([\s\S]*);$/, "INSERT INTO $1 ON CONFLICT DO NOTHING;")
        .replace(/^UPDATE OR IGNORE /, "UPDATE ")
        .replace(/= max\(last_task_number,/, "= GREATEST(last_task_number,"),
    )
    .join("\n");
}

/** Step 1 and 2: the database as the release `from` made it, with its demo data. */
async function createReleaseDatabase() {
  begin("take the release's files from its tag");
  rmSync(tagDir, { recursive: true, force: true });
  mkdirSync(tagDir, { recursive: true });
  const archive = spawnSync(
    "sh",
    ["-c", `git archive "${from}" migrations migrations-postgres scripts packages/core/src | tar -x -C "${tagDir}"`],
    { encoding: "utf8" },
  );
  check(archive.status === 0, `no files of ${from}: ${archive.stderr}`);

  begin("create the release's database with its own migrations");
  rmSync(state, { recursive: true, force: true });
  const { buildSeedSql } = (await import(
    new URL(`../../${tagDir}/scripts/seed/build-seed-sql.ts`, import.meta.url).href
  )) as {
    buildSeedSql: (today?: Date, dialect?: string) => string;
  };
  if (database === "postgres") {
    await recreateE2ePostgres(port);
    // The release's own migrator, which reads the release's own migrations-postgres/.
    run("node", [`${tagDir}/scripts/db/migrate-postgres.ts`], { PROJECTFLARE_POSTGRES_URL: postgresUrl });
    begin("load the release's demo data");
    const seed = buildSeedSql(new Date(), "postgres");
    await postgresSql(postgresUrl, /INSERT OR IGNORE/.test(seed) ? seedForPostgres(seed) : seed);
  } else {
    // wrangler.toml with the release's migrations in place of this checkout's.
    const toml = readFileSync("wrangler.toml", "utf8").replace(
      /^\[\[d1_databases\]\]$/m,
      `[[d1_databases]]\nmigrations_dir = "${tagDir}/migrations"`,
    );
    check(toml.includes("migrations_dir"), "wrangler.toml has no [[d1_databases]]");
    writeFileSync(tagConfig, toml);
    try {
      wrangler([
        "d1",
        "migrations",
        "apply",
        "projectflare",
        "--local",
        `--persist-to=${state}`,
        `--config=${tagConfig}`,
      ]);
    } finally {
      rmSync(tagConfig, { force: true });
    }
    begin("load the release's demo data");
    writeFileSync(`${tagDir}/seed.sql`, buildSeedSql());
    wrangler(["d1", "execute", "projectflare", "--local", `--persist-to=${state}`, `--file=${tagDir}/seed.sql`]);
  }
}

const bookkeeping = new Set(["d1_migrations", "schema_migrations", "sqlite_sequence", "_cf_KV", "_cf_METADATA"]);

type Snapshot = { tables: Record<string, { count: number; ids: string[] | null }>; latest: string };

/** Every table's row count, and the ids of those that have one. */
async function snapshot(): Promise<Snapshot> {
  const names = (
    await query(
      database === "postgres"
        ? "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1"
        : "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%_fts%' ORDER BY 1",
    )
  )
    .map((row) => String(row.name))
    .filter((name) => !bookkeeping.has(name));
  const withId = new Set(
    (
      await query(
        database === "postgres"
          ? "SELECT table_name AS name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'id'"
          : "SELECT m.name AS name FROM sqlite_master m JOIN pragma_table_info(m.name) c ON c.name = 'id' WHERE m.type = 'table'",
      )
    ).map((row) => String(row.name)),
  );
  // A few queries for all tables (each one is a `wrangler d1 execute` on D1, which takes few SELECTs in a UNION).
  const text = database === "postgres" ? "id::text" : "CAST(id AS TEXT)";
  const union = async (select: (name: string) => string, of: string[]) => {
    const rows: Row[] = [];
    for (let at = 0; at < of.length; at += 5) {
      rows.push(
        ...(await query(
          of
            .slice(at, at + 5)
            .map(select)
            .join(" UNION ALL "),
        )),
      );
    }
    return rows;
  };
  const counts = await union((name) => `SELECT '${name}' AS name, COUNT(*) AS count FROM "${name}"`, names);
  const ids = await union(
    (name) => `SELECT '${name}' AS name, ${text} AS id FROM "${name}"`,
    names.filter((name) => withId.has(name)),
  );
  const tables: Snapshot["tables"] = {};
  for (const row of counts) {
    const name = String(row.name);
    tables[name] = { count: Number(row.count), ids: withId.has(name) ? [] : null };
  }
  for (const row of ids) tables[String(row.name)]!.ids!.push(String(row.id));
  const [latest] = await query(
    database === "postgres"
      ? "SELECT name FROM schema_migrations ORDER BY name DESC LIMIT 1"
      : "SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1",
  );
  return { tables, latest: String(latest?.name ?? "") };
}

/** Step 3: this checkout's migrations, applied as a deploy applies them, and once more. */
async function applyCandidateMigrations() {
  begin("apply the candidate's migrations");
  const d1 = ["d1", "migrations", "apply", "projectflare", "--local", `--persist-to=${state}`];
  if (database === "postgres") {
    await migratePostgres(postgresUrl, (message) => console.log(`  ${message}`));
  } else {
    wrangler(d1);
  }
  begin("apply them again: nothing is pending");
  if (database === "postgres") {
    const pending = await migratePostgres(postgresUrl, () => {});
    check(pending.length === 0, `the second run applied ${pending.join(", ")}`);
  } else {
    check(/No migrations to apply/i.test(wrangler(d1)), "the second run still had migrations to apply");
  }
}

/** No row of before is gone: every table is still there with at least its rows, and every id it had. */
function checkKept(before: Snapshot, after: Snapshot) {
  for (const [name, was] of Object.entries(before.tables)) {
    const now = after.tables[name];
    check(now, `table ${name} is gone`);
    check(now.count >= was.count, `${name} had ${was.count} rows, now ${now.count}`);
    const ids = new Set(now.ids ?? []);
    const lost = (was.ids ?? []).filter((id) => !ids.has(id));
    check(lost.length === 0, `${name} lost ${lost.length} rows (${lost.slice(0, 3).join(", ")})`);
  }
}

async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  check(response.ok, `${method} ${path} → ${response.status} ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : undefined) as T;
}

let worker: ChildProcess | null = null;

async function startCandidate() {
  begin("start the candidate's Worker on the upgraded database");
  worker = spawn("node", ["scripts/e2e/server.ts"], {
    stdio: ["ignore", "ignore", "inherit"],
    env: {
      ...env,
      E2E_PORT: port,
      E2E_PREPARED: "1",
      E2E_SKIP_BUILD: "1",
      E2E_DATABASE: database === "postgres" ? "postgres" : "",
    },
  });
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    if (worker.exitCode !== null) throw new Error(`the e2e server stopped with ${worker.exitCode}`);
    const live = await fetch(`${base}/api/health/live`).then(
      (response) => response.ok,
      () => false,
    );
    if (live) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("the Worker did not start in 3 minutes");
}

async function stopCandidate() {
  if (!worker || worker.exitCode !== null) return;
  const stopped = new Promise((resolve) => worker!.once("exit", resolve));
  worker.kill("SIGTERM");
  await Promise.race([stopped, new Promise((resolve) => setTimeout(resolve, 10_000))]);
}

type Named = { id: string; title?: string; name?: string };
const list = <T>(answer: T[] | { items?: T[] }): T[] => (Array.isArray(answer) ? answer : (answer.items ?? []));

/** Step 4: the candidate is ready, reads what the release wrote, and writes. */
async function checkCandidate(before: Snapshot) {
  begin("readiness");
  const ready = await api<{ ready: boolean; checks: Record<string, string> }>("GET", "/api/health/ready");
  check(ready.ready && ready.checks.schema === "ok" && ready.checks.database === "ok", JSON.stringify(ready));
  const diagnostics = await api("GET", "/api/system/diagnostics");
  check(
    diagnostics.migration?.latest === diagnostics.migration?.expected,
    `migration ${JSON.stringify(diagnostics.migration)}`,
  );

  begin("read what the release wrote");
  const was = (table: string) => before.tables[table]?.ids ?? [];
  const has = (rows: { id?: string; userId?: string }[], ids: string[], what: string) => {
    const got = new Set(rows.map((row) => row.id ?? row.userId));
    const missing = ids.filter((id) => !got.has(id));
    check(missing.length === 0, `${what}: ${missing.length} of ${ids.length} not returned (${missing.slice(0, 3)})`);
  };
  await api("GET", "/api/me");
  const [workspaceId] = was("workspaces");
  check(workspaceId, "the release's demo data has no organization");
  has(list(await api("GET", "/api/workspaces")), was("workspaces"), "organizations");
  has(list(await api("GET", `/api/workspaces/${workspaceId}/members`)), was("users"), "members");
  const projects = list<Named>(await api("GET", `/api/workspaces/${workspaceId}/projects`));
  has(projects, was("projects"), "projects");

  const taskRows = await query("SELECT id, project_id, title FROM tasks ORDER BY id");
  const pageRows = await query("SELECT id, project_id, title FROM wiki_pages ORDER BY id");
  check(taskRows.length > 0 && pageRows.length > 0, "the release's demo data has no tasks or no wiki pages");
  const idsOf = (rows: Row[], table: string, projectId: string) =>
    rows
      .filter((row) => row.project_id === projectId && was(table).includes(String(row.id)))
      .map((row) => String(row.id));
  for (const projectId of was("projects")) {
    const tasks = list<Named>(await api("GET", `/api/projects/${projectId}/tasks?limit=1000`));
    has(tasks, idsOf(taskRows, "tasks", projectId), `tasks of ${projectId}`);
    const pages = list<Named>(await api("GET", `/api/projects/${projectId}/wiki`));
    has(pages, idsOf(pageRows, "wiki_pages", projectId), `wiki pages of ${projectId}`);
  }
  const old = (rows: Row[], table: string) => rows.filter((row) => was(table).includes(String(row.id)));
  // Each task and page of before, one by one, with its comments, history and revisions.
  for (const row of old(taskRows, "tasks")) {
    const task = await api<Named>("GET", `/api/tasks/${row.id}`);
    check(task.title === row.title, `task ${row.id} reads "${task.title}", was "${row.title}"`);
    await api("GET", `/api/tasks/${row.id}/comments`);
    await api("GET", `/api/tasks/${row.id}/history`);
  }
  for (const row of old(pageRows, "wiki_pages")) {
    const page = await api<Named>("GET", `/api/wiki/${row.id}`);
    check(page.title === row.title, `wiki page ${row.id} reads "${page.title}", was "${row.title}"`);
    await api("GET", `/api/wiki/${row.id}/revisions`);
  }
  const [oldTask] = old(taskRows, "tasks");
  const [oldPage] = old(pageRows, "wiki_pages");
  check(oldTask && oldPage, "the release's demo data has no task or no wiki page");

  begin("write to what the release wrote");
  const projectId = String(oldTask.project_id);
  const renamed = await api<Named>("PATCH", `/api/tasks/${oldTask.id}`, {
    title: `${oldTask.title} (after the upgrade)`,
  });
  check(renamed.title === `${oldTask.title} (after the upgrade)`, "the old task kept its old title");
  await api("POST", `/api/tasks/${oldTask.id}/comments`, { body: "A comment written after the upgrade." });
  const comments = list<{ body?: string }>(await api("GET", `/api/tasks/${oldTask.id}/comments`));
  check(
    comments.some((comment) => comment.body?.includes("after the upgrade")),
    "the new comment is not read back",
  );
  const created = await api<Named>("POST", `/api/projects/${projectId}/tasks`, {
    title: "A task made after the upgrade",
  });
  check((await api<Named>("GET", `/api/tasks/${created.id}`)).title === "A task made after the upgrade", "new task");
  const history = list(await api("GET", `/api/tasks/${oldTask.id}/history`));
  check(history.length > 0, "the old task's change left no history");
  const newPage = await api<Named>("POST", `/api/projects/${String(oldPage.project_id)}/wiki`, {
    title: "A page made after the upgrade",
    body: "Written by the candidate.",
  });
  check((await api<Named>("GET", `/api/wiki/${newPage.id}`)).title === "A page made after the upgrade", "new page");
}

let failure: string | null = null;
try {
  if (process.env.E2E_SKIP_BUILD !== "1") {
    begin("build the candidate");
    run("pnpm", ["build"]);
  }
  await createReleaseDatabase();
  begin("note what the release's database holds");
  const before = await snapshot();
  check(before.tables.tasks?.count && before.tables.users?.count, "the release's database is empty");
  await applyCandidateMigrations();
  begin("every row of before is still there");
  const after = await snapshot();
  checkKept(before, after);
  console.log(`  ${before.latest} → ${after.latest}, ${Object.keys(before.tables).length} tables kept`);
  await startCandidate();
  await checkCandidate(before);
} catch (error) {
  failure = `${step}: ${error instanceof Error ? error.message : String(error)}`;
  console.error(`FAILED at ${failure}`);
} finally {
  await stopCandidate();
}
const file = writeResult({ from, database, failedAt: failure ? step : null });
console.log(`upgrade ${from} → candidate on ${database}: ${failure ? "FAIL" : "PASS"} (${file})`);
process.exit(failure ? 1 : 0);
