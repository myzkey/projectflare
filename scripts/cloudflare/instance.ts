/**
 * Provisions or updates one instance non-interactively, from a manifest (docs/adr/0002-instance-provisioning.md).
 * Run it in the source of the release the manifest names (its archive, installed and built):
 *
 *   node scripts/cloudflare/instance.ts plan  --manifest instance.json --result result.json
 *   node scripts/cloudflare/instance.ts apply --manifest instance.json --result result.json
 *        [--operation-id <id>] [--adopt] [--rollback]
 *
 * `plan` only reads: it checks the manifest, the account, who owns each resource and whether the release may replace
 * what runs. `apply` provisions a new instance or updates one (docs/updates.md, "Updates from a control plane"), in
 * the stages validate → inspect → compatibility → claim → lock → backup → deploy → secrets → provision → ready; each
 * is safe to run again, so a failed run is resumed by running it again with the same --operation-id. The result file
 * is the machine-readable answer; it never holds a secret.
 * Wrangler is authenticated by CLOUDFLARE_API_TOKEN; secret values come from PROJECTFLARE_SECRET_<NAME>.
 */
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import {
  compatibility,
  deployEnvironment,
  type Holder,
  type InstanceManifest,
  type InstanceResult,
  isOperationId,
  lastStatementRows,
  lockSql,
  overallStatus,
  ownership,
  type Ownership,
  parseManifest,
  queueOwnership,
  queueState,
  redact,
  runsRelease,
  secretValues,
  siteConfig,
  type Stage,
  type StageName,
  stageNames,
  timeTravelBookmark,
  unlockSql,
  unsupportedBindings,
  workerExists,
  workerOwnership,
} from "./instance-lib.ts";
import { findD1Id, latestMigration, parseCreatedD1Id } from "./lib.ts";
import { handOver, isMissingTable, sqlString } from "./release.ts";

const command = process.argv[2];
const arg = (name: string) => {
  const index = process.argv.indexOf(`--${name}`);
  return index > 0 ? (process.argv[index + 1] ?? null) : null;
};
const adopt = process.argv.includes("--adopt");
const rollback = process.argv.includes("--rollback");
const operationId = arg("operation-id") ?? `op_${randomUUID()}`;
const resultPath = arg("result");
const log = (message: string) => console.error(`[projectflare instance] ${message}`);

let secrets: Record<string, string> = {};
const stages: Stage[] = stageNames.map((name) => ({ name, status: "pending" }));
const result: InstanceResult = {
  version: 1,
  command: command === "plan" ? "plan" : "apply",
  instanceId: null,
  release: null,
  status: "failed",
  resources: {},
  migration: null,
  versionId: null,
  operationId,
  compatibility: null,
  backup: null,
  stages,
};

function save() {
  const text = `${JSON.stringify(result, null, 2)}\n`;
  if (resultPath) writeFileSync(resultPath, text);
  else process.stdout.write(text);
}

async function stage<T>(name: StageName, work: () => Promise<T> | T): Promise<T> {
  const entry = stages.find((candidate) => candidate.name === name) as Stage;
  entry.status = "running";
  entry.startedAt = new Date().toISOString();
  try {
    const value = await work();
    entry.status = entry.status === "running" ? "done" : entry.status;
    return value;
  } catch (error) {
    entry.status = "failed";
    entry.error = redact(error instanceof Error ? error.message : String(error), secrets);
    throw error;
  } finally {
    entry.finishedAt = new Date().toISOString();
  }
}

const skip = (name: StageName, why: string) => {
  const entry = stages.find((candidate) => candidate.name === name) as Stage;
  entry.status = "skipped";
  entry.detail = { why };
};

function wrangler(manifest: InstanceManifest, args: string[], input?: string) {
  const run = spawnSync("pnpm", ["exec", "wrangler", ...args], {
    encoding: "utf8",
    input,
    env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: manifest.accountId },
  });
  return { ok: run.status === 0, output: `${run.stdout ?? ""}${run.stderr ?? ""}` };
}

const claimSql = (instanceId: string) =>
  "CREATE TABLE IF NOT EXISTS instance_identity (id TEXT PRIMARY KEY CHECK (id = 'instance'), " +
  "instance_id TEXT NOT NULL, claimed_at TEXT NOT NULL); " +
  `INSERT INTO instance_identity (id, instance_id, claimed_at) VALUES ('instance', ${sqlString(instanceId)}, ` +
  `${sqlString(new Date().toISOString())}) ON CONFLICT (id) DO NOTHING; SELECT instance_id FROM instance_identity`;

type SqlAnswer<T> = { ok: true; rows: T[] } | { ok: false; missingTable: boolean };

/** Runs SQL on the instance's database (D1 through wrangler, PostgreSQL directly); the last statement's rows. */
async function query<T>(manifest: InstanceManifest, sql: string): Promise<SqlAnswer<T>> {
  if (manifest.database === "postgres") {
    const client = new pg.Client({ connectionString: postgresUrl() });
    await client.connect();
    try {
      const answer = (await client.query(sql)) as unknown as pg.QueryResult | pg.QueryResult[];
      const last = Array.isArray(answer) ? answer.at(-1) : answer;
      return { ok: true, rows: (last?.rows ?? []) as T[] };
    } catch (error) {
      return { ok: false, missingTable: (error as { code?: string }).code === "42P01" };
    } finally {
      await client.end();
    }
  }
  const run = wrangler(manifest, ["d1", "execute", manifest.resources.d1, "--remote", "--json", "--command", sql]);
  const rows = run.ok ? lastStatementRows<T>(run.output) : null;
  return rows ? { ok: true, rows } : { ok: false, missingTable: isMissingTable(run.output) };
}

function postgresUrl() {
  const url = process.env.PROJECTFLARE_POSTGRES_URL?.trim();
  if (!url) throw new Error("set PROJECTFLARE_POSTGRES_URL for an instance on PostgreSQL");
  return url;
}

const ownTables = "('d1_migrations', 'schema_migrations', 'instance_identity', 'instance_operation_lock')";

/** Who the database says it belongs to (its claim), or whether it is empty. */
async function databaseHolder(manifest: InstanceManifest): Promise<{ holder: Holder; id: string | null }> {
  let id: string | null = null;
  if (manifest.database === "d1") {
    const listed = wrangler(manifest, ["d1", "list", "--json"]);
    if (!listed.ok) return { holder: { kind: "unknown", reason: "cannot list D1 databases" }, id: null };
    id = findD1Id(listed.output, manifest.resources.d1);
    if (!id) return { holder: { kind: "absent" }, id: null };
  }
  const claimed = await query<{ instance_id: string }>(
    manifest,
    "SELECT instance_id FROM instance_identity WHERE id = 'instance'",
  );
  if (claimed.ok && claimed.rows[0])
    return { holder: { kind: "claimed", instanceId: claimed.rows[0].instance_id }, id };
  if (!claimed.ok && !claimed.missingTable)
    return { holder: { kind: "unknown", reason: "cannot read the database" }, id };
  const tables = await query<{ n: number | string }>(
    manifest,
    manifest.database === "postgres"
      ? `SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = 'public' AND table_name NOT IN ${ownTables}`
      : `SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT IN ${ownTables}`,
  );
  if (!tables.ok) return { holder: { kind: "unknown", reason: "cannot read the database" }, id };
  return { holder: Number(tables.rows[0]?.n ?? 0) === 0 ? { kind: "empty" } : { kind: "unclaimed" }, id };
}

const markerKey = ".projectflare/instance.json";

/** Who the R2 bucket says it belongs to (an object the claim writes). */
function r2Holder(manifest: InstanceManifest): Holder {
  const buckets = wrangler(manifest, ["r2", "bucket", "list"]);
  if (!buckets.ok) return { kind: "unknown", reason: "cannot list R2 buckets" };
  if (!new RegExp(`(^|\\s|")${manifest.resources.r2}($|\\s|")`, "m").test(buckets.output)) return { kind: "absent" };
  const marker = wrangler(manifest, [
    "r2",
    "object",
    "get",
    `${manifest.resources.r2}/${markerKey}`,
    "--remote",
    "--pipe",
  ]);
  if (!marker.ok) return { kind: "empty" };
  try {
    const instanceId = (JSON.parse(marker.output) as { instanceId?: string }).instanceId;
    return instanceId ? { kind: "claimed", instanceId } : { kind: "unclaimed" };
  } catch {
    return { kind: "unclaimed" };
  }
}

async function inspect(manifest: InstanceManifest) {
  const whoami = wrangler(manifest, ["whoami"]);
  if (!whoami.ok || !whoami.output.includes(manifest.accountId)) {
    throw new Error("wrangler is not authenticated for the manifest's account");
  }
  const d1 = await databaseHolder(manifest);
  const database = ownership(manifest.instanceId, d1.holder, adopt);
  const bucket = ownership(manifest.instanceId, r2Holder(manifest), adopt);
  const queues = Object.fromEntries(
    [manifest.resources.queue, `${manifest.resources.queue}-dlq`].map((name) => {
      const info = wrangler(manifest, ["queues", "info", name]);
      return [name, queueOwnership(manifest.resources.worker, queueState(info.ok, info.output))];
    }),
  ) as Record<string, Ownership>;
  const deployments = wrangler(manifest, ["deployments", "list", "--name", manifest.resources.worker, "--json"]);
  const exists = workerExists(deployments.ok, deployments.output);
  const worker = workerOwnership(exists, database);
  const plan = { database, bucket, queues, worker };
  const refused = [["d1", database], ["r2", bucket], ...Object.entries(queues), ["worker", worker]].filter(
    ([, decision]) => !(decision as Ownership).ok,
  );
  result.resources = { ...plan, d1Id: d1.id };
  if (refused.length) {
    throw new Error(
      `refused: ${refused.map(([name, decision]) => `${name} ${(decision as { reason: string }).reason}`).join("; ")}`,
    );
  }
  // Not known is refused above.
  return { plan, d1Id: d1.id, workerExists: exists === true, databaseExists: d1.holder.kind !== "absent" };
}

const migrationsFolder = (manifest: InstanceManifest) =>
  manifest.database === "postgres" ? "migrations-postgres" : "migrations";

/** What runs now and what the database holds, against the release: refused before anything changes. */
async function checkCompatibility(
  manifest: InstanceManifest,
  inspected: { workerExists: boolean; databaseExists: boolean },
) {
  const releaseToml = readFileSync("wrangler.toml", "utf8");
  const unsupported = unsupportedBindings(releaseToml);
  if (unsupported.length)
    throw new Error(`the release needs bindings this script cannot provide: ${unsupported.join(", ")}`);
  const health = inspected.workerExists
    ? ((await fetch(`${manifest.url}/api/health`, { signal: AbortSignal.timeout(10_000) })
        .then((response) => response.json())
        .catch(() => null)) as { version?: string; build?: string | null } | null)
    : null;
  const applied = inspected.databaseExists
    ? await query<{ name: string | null }>(
        manifest,
        `SELECT MAX(name) AS name FROM ${manifest.database === "postgres" ? "schema_migrations" : "d1_migrations"}`,
      )
    : null;
  if (applied && !applied.ok && !applied.missingTable) throw new Error("cannot read the database's migrations");
  const decision = compatibility(
    {
      workerExists: inspected.workerExists,
      running: typeof health?.version === "string" ? { version: health.version, build: health.build ?? null } : null,
      databaseMigration: applied?.ok ? (applied.rows[0]?.name ?? null) : null,
      target: { ...manifest.release, migration: latestMigration(readdirSync(migrationsFolder(manifest))) },
    },
    { rollback },
  );
  result.compatibility = decision;
  if (!decision.ok) throw new Error(decision.reason);
  return decision;
}

/** One run at a time: an in-app update or another operation holding the lock refuses this one. */
async function lock(manifest: InstanceManifest) {
  const inApp = await query<{ n: number | string }>(
    manifest,
    "SELECT COUNT(*) AS n FROM system_updates WHERE active_lock = 'active'",
  );
  if (inApp.ok && Number(inApp.rows[0]?.n ?? 0) > 0) throw new Error("an update requested in the app is in progress");
  const taken = await query<{ operation_id: string; expires_at: string }>(
    manifest,
    lockSql(operationId, "apply", new Date()),
  );
  if (!taken.ok) throw new Error("could not take the operation lock");
  const holder = taken.rows.at(-1);
  if (holder?.operation_id !== operationId) {
    throw new Error(`operation ${holder?.operation_id ?? "unknown"} holds the lock until ${holder?.expires_at ?? "?"}`);
  }
  locked = manifest;
}

let locked: InstanceManifest | null = null;

async function unlock() {
  if (!locked) return;
  const done = await query(locked, unlockSql(operationId)).catch(() => ({ ok: false }));
  if (!done.ok) log(`could not free the operation lock; it expires by itself`);
}

/** A restore point before migrations: D1 Time Travel's bookmark; PostgreSQL's backups are its provider's. */
function backup(manifest: InstanceManifest, databaseExisted: boolean) {
  if (!databaseExisted) return skip("backup", "new database");
  if (manifest.database === "postgres") {
    result.backup = { kind: "external", note: "use the PostgreSQL provider's point-in-time recovery" };
    return;
  }
  const info = wrangler(manifest, ["d1", "time-travel", "info", manifest.resources.d1, "--json"]);
  const bookmark = info.ok ? timeTravelBookmark(info.output) : null;
  if (!bookmark) throw new Error("could not read a D1 Time Travel bookmark before migrating");
  result.backup = { kind: "d1_time_travel", bookmark };
}

/** Creates the D1 database if needed and claims it and the bucket for this instance, before anything else. */
async function claim(manifest: InstanceManifest, d1Id: string | null): Promise<string | null> {
  let id = d1Id;
  if (manifest.database === "d1" && !id) {
    const created = wrangler(manifest, ["d1", "create", manifest.resources.d1]);
    id =
      parseCreatedD1Id(created.output) ??
      findD1Id(wrangler(manifest, ["d1", "list", "--json"]).output, manifest.resources.d1);
    if (!id) throw new Error("could not create the D1 database");
  }
  const claimed = await query<{ instance_id: string }>(manifest, claimSql(manifest.instanceId));
  // Another run may have claimed it a moment earlier: then it is not ours.
  if (!claimed.ok || claimed.rows.at(-1)?.instance_id !== manifest.instanceId) {
    throw new Error("the database was claimed by another instance");
  }
  const bucket = wrangler(manifest, ["r2", "bucket", "create", manifest.resources.r2]);
  if (!bucket.ok && !/already exists|already owned/i.test(bucket.output))
    throw new Error("could not create the R2 bucket");
  const folder = mkdtempSync(join(tmpdir(), "projectflare-claim-"));
  try {
    const file = join(folder, "instance.json");
    writeFileSync(file, JSON.stringify({ instanceId: manifest.instanceId }));
    const put = wrangler(manifest, [
      "r2",
      "object",
      "put",
      `${manifest.resources.r2}/${markerKey}`,
      "--remote",
      "--file",
      file,
    ]);
    if (!put.ok) throw new Error("could not write the R2 claim");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  return id;
}

/** The release's own deploy script, delegated: resources, migrations, Worker, health check. */
function deploy(manifest: InstanceManifest, d1Id: string | null) {
  const folder = mkdtempSync(join(tmpdir(), "projectflare-instance-"));
  try {
    const site = join(folder, "wrangler.toml");
    const resultFile = join(folder, "deploy-result.json");
    writeFileSync(site, siteConfig(manifest, d1Id));
    const run = spawnSync("node", ["scripts/cloudflare/deploy.ts", "deploy"], {
      stdio: ["ignore", "inherit", "inherit"],
      env: {
        ...process.env,
        ...deployEnvironment(manifest),
        ...(d1Id ? { PROJECTFLARE_D1_ID: d1Id } : {}),
        [handOver.delegated]: "1",
        [handOver.siteConfig]: site,
        [handOver.releaseTag]: manifest.release.tag,
        [handOver.sourceCommit]: manifest.release.commit,
        [handOver.resultFile]: resultFile,
      },
    });
    if (run.status !== 0) throw new Error(`the deploy script failed (exit ${run.status})`);
    const deployed = JSON.parse(readFileSync(resultFile, "utf8")) as { versionId: string | null };
    result.versionId = deployed.versionId;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function putSecrets(manifest: InstanceManifest) {
  if (!manifest.secrets.length) return skip("secrets", "none in the manifest");
  const folder = mkdtempSync(join(tmpdir(), "projectflare-secrets-"));
  try {
    const file = join(folder, "secrets.json");
    writeFileSync(file, JSON.stringify(secrets), { mode: 0o600 });
    const put = wrangler(manifest, ["secret", "bulk", file, "--name", manifest.resources.worker]);
    if (!put.ok) throw new Error("could not set the secrets");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

async function provision(manifest: InstanceManifest) {
  if (!manifest.owner) return skip("provision", "no owner in the manifest");
  const response = await fetch(`${manifest.url}/api/system/provision`, {
    method: "POST",
    headers: { authorization: `Bearer ${secrets.PROVISIONING_SECRET}`, "content-type": "application/json" },
    body: JSON.stringify({ instanceId: manifest.instanceId, owner: manifest.owner }),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(`provisioning answered ${response.status} ${body.error ?? ""}`.trim());
  }
}

/**
 * The deployed version, asked with the provisioning secret when the instance has one (diagnostics), else from the
 * public health check: the run succeeds only when the release itself answers.
 */
async function deployedRelease(manifest: InstanceManifest) {
  const secret = secrets.PROVISIONING_SECRET;
  const response = await fetch(`${manifest.url}${secret ? "/api/system/diagnostics" : "/api/health"}`, {
    headers: secret ? { authorization: `Bearer ${secret}` } : {},
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  const answer = (await response?.json().catch(() => null)) as { version?: string; build?: string } | null;
  if (!response?.ok || !runsRelease(answer, manifest.release)) {
    throw new Error(
      `the instance answers ${response?.status ?? "nothing"} with version ${answer?.version ?? "?"} (${answer?.build ?? "?"}), not ${manifest.release.tag}`,
    );
  }
  return { checkedWith: secret ? "diagnostics" : "health" };
}

async function readiness(manifest: InstanceManifest) {
  // A new version can take a moment to answer everywhere.
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const response = await fetch(`${manifest.url}/api/health/ready`).catch(() => null);
    const body = (await response?.json().catch(() => null)) as {
      ready: boolean;
      checks: Record<string, string>;
    } | null;
    if (body?.ready || attempt === 5) return body;
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  return null;
}

async function main() {
  if (command !== "plan" && command !== "apply") throw new Error("usage: instance.ts plan|apply --manifest <file>");
  const manifestPath = arg("manifest");
  if (!manifestPath) throw new Error("--manifest is required");
  if (!isOperationId(operationId)) throw new Error("--operation-id: 8–64 characters of A-Z, a-z, 0-9, _ and -");
  const manifest = await stage("validate", () => {
    const parsed = parseManifest(JSON.parse(readFileSync(manifestPath, "utf8")));
    if (command === "apply") secrets = secretValues(parsed, process.env);
    return parsed;
  });
  result.instanceId = manifest.instanceId;
  result.release = manifest.release;
  const inspected = await stage("inspect", () => inspect(manifest));
  const decision = await stage("compatibility", () => checkCompatibility(manifest, inspected));
  (stages.find((entry) => entry.name === "compatibility") as Stage).detail = { kind: decision.kind };
  if (command === "plan") {
    for (const name of stageNames.slice(3)) skip(name, "plan only reads");
    result.status = "planned";
    return;
  }
  const d1Id = await stage("claim", () => claim(manifest, inspected.d1Id));
  result.resources = { ...result.resources, d1Id };
  await stage("lock", () => lock(manifest));
  try {
    await stage("backup", () => backup(manifest, inspected.databaseExists));
    await stage("deploy", () => deploy(manifest, d1Id));
    await stage("secrets", () => putSecrets(manifest));
    await stage("provision", () => provision(manifest));
    const ready = await stage("ready", async () => {
      const answer = await readiness(manifest);
      const checked = answer?.ready || answer?.checks ? await deployedRelease(manifest) : null;
      return { answer, checked };
    });
    (stages.at(-1) as Stage).detail = { checks: ready.answer?.checks ?? null, checkedWith: ready.checked?.checkedWith };
    result.migration = latestMigration(readdirSync(migrationsFolder(manifest)));
    result.status = overallStatus(stages, ready.answer);
    if (result.status === "failed") (stages.at(-1) as Stage).status = "failed";
  } finally {
    await unlock();
  }
}

main()
  .catch((error: unknown) => {
    log(redact(error instanceof Error ? error.message : String(error), secrets));
    result.status = "failed";
  })
  .finally(() => {
    save();
    process.exit(result.status === "failed" ? 1 : 0);
  });
