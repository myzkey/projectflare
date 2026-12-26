/**
 * Provisions or updates one instance non-interactively, from a manifest (docs/adr/0002-instance-provisioning.md).
 * Run it in the source of the release the manifest names (its archive, installed and built):
 *
 *   node scripts/cloudflare/instance.ts plan  --manifest instance.json --result result.json
 *   node scripts/cloudflare/instance.ts apply --manifest instance.json --result result.json [--adopt]
 *
 * `plan` only reads: it checks the manifest, the account and who owns each resource. `apply` runs the stages
 * validate → inspect → claim → deploy → secrets → provision → ready; each is safe to run again, so a failed run is
 * resumed by running it again. The result file is the machine-readable answer; it never holds a secret.
 * Wrangler is authenticated by CLOUDFLARE_API_TOKEN; secret values come from PROJECTFLARE_SECRET_<NAME>.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  deployEnvironment,
  type Holder,
  type InstanceManifest,
  type InstanceResult,
  lastStatementRows,
  overallStatus,
  ownership,
  type Ownership,
  parseManifest,
  queueConsumers,
  queueOwnership,
  redact,
  secretValues,
  siteConfig,
  type Stage,
  type StageName,
  stageNames,
  workerOwnership,
} from "./instance-lib.ts";
import { findD1Id, parseCreatedD1Id } from "./lib.ts";
import { d1Rows, handOver, isMissingTable, sqlString } from "./release.ts";

const command = process.argv[2];
const arg = (name: string) => {
  const index = process.argv.indexOf(`--${name}`);
  return index > 0 ? (process.argv[index + 1] ?? null) : null;
};
const adopt = process.argv.includes("--adopt");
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

/** Who the D1 database says it belongs to. */
function d1Holder(manifest: InstanceManifest): { holder: Holder; id: string | null } {
  const listed = wrangler(manifest, ["d1", "list", "--json"]);
  if (!listed.ok) return { holder: { kind: "unknown", reason: "cannot list D1 databases" }, id: null };
  const id = findD1Id(listed.output, manifest.resources.d1);
  if (!id) return { holder: { kind: "absent" }, id: null };
  const query = (sql: string) =>
    wrangler(manifest, ["d1", "execute", manifest.resources.d1, "--remote", "--json", "--command", sql]);
  const claimed = query("SELECT instance_id FROM instance_identity WHERE id = 'instance'");
  if (claimed.ok) {
    const [row] = d1Rows<{ instance_id: string }>(claimed.output) ?? [];
    if (row) return { holder: { kind: "claimed", instanceId: row.instance_id }, id };
  } else if (!isMissingTable(claimed.output)) {
    return { holder: { kind: "unknown", reason: "cannot read the D1 database" }, id };
  }
  const tables = query(
    "SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT IN ('d1_migrations', 'instance_identity')",
  );
  const [count] = (tables.ok ? d1Rows<{ n: number }>(tables.output) : null) ?? [];
  if (!tables.ok) return { holder: { kind: "unknown", reason: "cannot read the D1 database" }, id };
  return { holder: Number(count?.n ?? 0) === 0 ? { kind: "empty" } : { kind: "unclaimed" }, id };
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

function inspect(manifest: InstanceManifest) {
  const whoami = wrangler(manifest, ["whoami"]);
  if (!whoami.ok || !whoami.output.includes(manifest.accountId)) {
    throw new Error("wrangler is not authenticated for the manifest's account");
  }
  const d1 = manifest.database === "d1" ? d1Holder(manifest) : { holder: { kind: "empty" } as Holder, id: null };
  const database = ownership(manifest.instanceId, d1.holder, adopt);
  const bucket = ownership(manifest.instanceId, r2Holder(manifest), adopt);
  const queues = Object.fromEntries(
    [manifest.resources.queue, `${manifest.resources.queue}-dlq`].map((name) => {
      const info = wrangler(manifest, ["queues", "info", name]);
      return [name, queueOwnership(manifest.resources.worker, info.ok ? queueConsumers(info.output) : null)];
    }),
  ) as Record<string, Ownership>;
  const workerExists = wrangler(manifest, ["deployments", "list", "--name", manifest.resources.worker, "--json"]).ok;
  const worker = workerOwnership(workerExists, database);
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
  return { plan, d1Id: d1.id };
}

/** Creates the D1 database if needed and claims it and the bucket for this instance, before anything else. */
function claim(manifest: InstanceManifest, d1Id: string | null): string | null {
  let id = d1Id;
  if (manifest.database === "d1") {
    if (!id) {
      const created = wrangler(manifest, ["d1", "create", manifest.resources.d1]);
      id =
        parseCreatedD1Id(created.output) ??
        findD1Id(wrangler(manifest, ["d1", "list", "--json"]).output, manifest.resources.d1);
      if (!id) throw new Error("could not create the D1 database");
    }
    const claimed = wrangler(manifest, [
      "d1",
      "execute",
      manifest.resources.d1,
      "--remote",
      "--json",
      "--command",
      claimSql(manifest.instanceId),
    ]);
    const rows = (claimed.ok ? lastStatementRows<{ instance_id: string }>(claimed.output) : null) ?? [];
    // Another run may have claimed it a moment earlier: then it is not ours.
    if (rows.at(-1)?.instance_id !== manifest.instanceId)
      throw new Error("the D1 database was claimed by another instance");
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
  const manifest = await stage("validate", () => {
    const parsed = parseManifest(JSON.parse(readFileSync(manifestPath, "utf8")));
    if (command === "apply") secrets = secretValues(parsed, process.env);
    return parsed;
  });
  result.instanceId = manifest.instanceId;
  result.release = manifest.release;
  const inspected = await stage("inspect", () => inspect(manifest));
  if (command === "plan") {
    for (const name of stageNames.slice(2)) skip(name, "plan only reads");
    result.status = "planned";
    return;
  }
  const d1Id = await stage("claim", () => claim(manifest, inspected.d1Id));
  result.resources = { ...result.resources, d1Id };
  await stage("deploy", () => deploy(manifest, d1Id));
  await stage("secrets", () => putSecrets(manifest));
  await stage("provision", () => provision(manifest));
  const ready = await stage("ready", () => readiness(manifest));
  (stages.at(-1) as Stage).detail = ready ? { checks: ready.checks } : { checks: null };
  result.status = overallStatus(stages, ready);
  if (result.status === "failed") (stages.at(-1) as Stage).status = "failed";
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
