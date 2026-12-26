/**
 * The pure parts of `scripts/cloudflare/instance.ts` (docs/adr/0002-instance-provisioning.md): the manifest, the
 * ownership rules, the generated site config and the result. No I/O here, so they are tested directly.
 */
import { isCommitSha } from "./release.ts";

export const manifestVersion = 1;

export type InstanceManifest = {
  version: 1;
  /** The control plane's id of the instance: [a-z0-9-], 3–40 characters. */
  instanceId: string;
  /** The Cloudflare account (wrangler gets it as CLOUDFLARE_ACCOUNT_ID). */
  accountId: string;
  /** The official release this source is (docs/releases.md): its tag and the commit the tag points to. */
  release: { tag: string; commit: string };
  database: "d1" | "postgres";
  resources: { worker: string; d1: string; r2: string; queue: string; hyperdrive?: string };
  /** Where the Worker answers once deployed (workers.dev or a route), for the checks. */
  url: string;
  /** Plain settings for the Worker ([vars]); never secrets. */
  vars: Record<string, string>;
  /** Names of the secrets to set; each value comes from PROJECTFLARE_SECRET_<NAME>, never from the manifest. */
  secrets: string[];
  /** The owner to provision after the deploy (managed mode), if the control plane wants this run to do it. */
  owner?: { issuer: string; subject: string; email: string; name?: string };
};

const namePattern = /^[a-z0-9][a-z0-9-]{1,62}$/;
const secretPattern = /^[A-Z][A-Z0-9_]{1,63}$/;
// Never set through [vars]: they are secrets, or the deploy script sets them itself.
const reservedVars = new Set([
  "PROVISIONING_SECRET",
  "DEPLOY_HOOK_URL",
  "GITHUB_WEBHOOK_SECRET",
  "APP_VERSION",
  "BUILD_ID",
  "RELEASE_TAG",
  "SOURCE_COMMIT",
  "AUTH_MODE",
  "MANAGED_INSTANCE_ID",
]);

export class ManifestError extends Error {}

/** The manifest, checked; anything missing, unknown or unsafe is refused with the field named. */
export function parseManifest(value: unknown): InstanceManifest {
  const fail = (field: string, why: string): never => {
    throw new ManifestError(`manifest ${field}: ${why}`);
  };
  if (!value || typeof value !== "object") fail("", "not an object");
  const m = value as Record<string, any>;
  if (m.version !== manifestVersion) fail("version", `must be ${manifestVersion}`);
  if (typeof m.instanceId !== "string" || !/^[a-z0-9][a-z0-9-]{2,39}$/.test(m.instanceId)) {
    fail("instanceId", "3–40 characters of a-z, 0-9 and -");
  }
  if (typeof m.accountId !== "string" || !/^[0-9a-f]{32}$/.test(m.accountId))
    fail("accountId", "a Cloudflare account id");
  if (!m.release || typeof m.release.tag !== "string" || !/^v\d+\.\d+\.\d+$/.test(m.release.tag)) {
    fail("release.tag", "a release tag such as v1.2.3");
  }
  if (!isCommitSha(m.release?.commit)) fail("release.commit", "the full commit of the tag");
  const database = m.database ?? "d1";
  if (database !== "d1" && database !== "postgres") fail("database", '"d1" or "postgres"');
  const r = m.resources ?? {};
  for (const key of ["worker", "d1", "r2", "queue"] as const) {
    if (typeof r[key] !== "string" || !namePattern.test(r[key]))
      fail(`resources.${key}`, "a resource name (a-z, 0-9, -)");
  }
  if (database === "postgres" && (typeof r.hyperdrive !== "string" || !namePattern.test(r.hyperdrive))) {
    fail("resources.hyperdrive", "required with PostgreSQL");
  }
  // Every resource is this instance's own: two of its names may not be the same either.
  const names = [r.d1, r.r2, r.queue, `${r.queue}-dlq`];
  if (new Set(names).size !== names.length) fail("resources", "names must differ");
  let url: URL | null = null;
  try {
    url = new URL(m.url);
  } catch {
    fail("url", "the Worker's https URL");
  }
  if (url?.protocol !== "https:") fail("url", "must be https");
  const vars = m.vars ?? {};
  if (typeof vars !== "object" || Array.isArray(vars)) fail("vars", "an object of strings");
  for (const [key, val] of Object.entries(vars)) {
    if (!/^[A-Z][A-Z0-9_]*$/.test(key) || typeof val !== "string")
      fail(`vars.${key}`, "a string with an upper-case name");
    if (reservedVars.has(key)) fail(`vars.${key}`, "is set by the script or is a secret");
  }
  const secrets = m.secrets ?? [];
  if (!Array.isArray(secrets) || !secrets.every((name) => typeof name === "string" && secretPattern.test(name))) {
    fail("secrets", "a list of secret names");
  }
  if (m.owner !== undefined) {
    const o = m.owner;
    if (!o || typeof o.issuer !== "string" || typeof o.subject !== "string" || typeof o.email !== "string") {
      fail("owner", "issuer, subject and email");
    }
    if (!secrets.includes("PROVISIONING_SECRET")) fail("owner", "needs the PROVISIONING_SECRET secret");
  }
  return {
    version: 1,
    instanceId: m.instanceId,
    accountId: m.accountId,
    release: { tag: m.release.tag, commit: m.release.commit },
    database,
    resources: {
      worker: r.worker,
      d1: r.d1,
      r2: r.r2,
      queue: r.queue,
      ...(r.hyperdrive ? { hyperdrive: r.hyperdrive } : {}),
    },
    url: (url as URL).toString().replace(/\/$/, ""),
    vars: vars as Record<string, string>,
    secrets,
    ...(m.owner ? { owner: m.owner } : {}),
  };
}

/** Each secret's value from PROJECTFLARE_SECRET_<NAME>; a missing one is an error naming it (never its value). */
export function secretValues(manifest: InstanceManifest, env: Record<string, string | undefined>) {
  const values: Record<string, string> = {};
  const missing: string[] = [];
  for (const name of manifest.secrets) {
    const value = env[`PROJECTFLARE_SECRET_${name}`];
    if (value) values[name] = value;
    else missing.push(name);
  }
  if (missing.length) throw new ManifestError(`missing secret values: ${missing.join(", ")}`);
  return values;
}

/** What a resource holds about its owner, as the inspection found it. */
export type Holder =
  | { kind: "absent" }
  | { kind: "empty" }
  | { kind: "claimed"; instanceId: string }
  | { kind: "unclaimed"; reason?: string }
  | { kind: "unknown"; reason: string };

export type Ownership =
  | { action: "create" | "reuse" | "claim"; ok: true }
  | { action: "refuse"; ok: false; reason: string };

/**
 * Whether this run may use a resource. Its own (claimed with this id) is reused; one that does not exist is created;
 * an empty one is claimed. One claimed by another instance is never touched; one with data but no claim (made before
 * claims, or by hand) only with --adopt. A name alone never proves ownership.
 */
export function ownership(instanceId: string, holder: Holder, adopt = false): Ownership {
  switch (holder.kind) {
    case "absent":
      return { action: "create", ok: true };
    case "empty":
      return { action: "claim", ok: true };
    case "claimed":
      return holder.instanceId === instanceId
        ? { action: "reuse", ok: true }
        : { action: "refuse", ok: false, reason: `belongs to instance ${holder.instanceId}` };
    case "unclaimed":
      return adopt
        ? { action: "claim", ok: true }
        : {
            action: "refuse",
            ok: false,
            reason: holder.reason ?? "holds data but no instance claim (pass --adopt if it is this one)",
          };
    default:
      return { action: "refuse", ok: false, reason: holder.reason };
  }
}

/**
 * Whether a Worker with this name exists, from `wrangler deployments list`: no answer is "not known", never "no",
 * since a failed call (token, network, API) must not let apply replace a Worker it could not see.
 */
export function workerExists(ok: boolean, output: string): boolean | null {
  if (ok) return true;
  // The Workers API's "script not found".
  return /\[code: 10007\]/.test(output) ? false : null;
}

/**
 * Who an existing R2 bucket belongs to, from `wrangler r2 object get <bucket>/<marker> --remote --pipe`. Wrangler
 * cannot list a bucket's objects, so a bucket without the marker is never taken for empty: it may hold another's
 * files. Only Wrangler's "The specified key does not exist." means no marker; any other failure is not known.
 */
export function r2MarkerHolder(ok: boolean, output: string): Holder {
  if (!ok) {
    return /The specified key does not exist\./.test(output)
      ? {
          kind: "unclaimed",
          reason: "exists without an instance claim and may hold objects (pass --adopt if it is this one)",
        }
      : { kind: "unknown", reason: "cannot read the R2 bucket's claim" };
  }
  try {
    const instanceId = (JSON.parse(output) as { instanceId?: unknown }).instanceId;
    return typeof instanceId === "string" && instanceId ? { kind: "claimed", instanceId } : { kind: "unclaimed" };
  } catch {
    return { kind: "unclaimed" };
  }
}

/**
 * A Worker that exists is replaced only when the database it would use is this instance's: otherwise the name could
 * be another customer's Worker.
 */
export function workerOwnership(exists: boolean | null, database: Ownership): Ownership {
  if (exists === null) {
    return { action: "refuse", ok: false, reason: "cannot tell whether a Worker with this name exists" };
  }
  if (!exists) return { action: "create", ok: true };
  if (database.ok && database.action === "reuse") return { action: "reuse", ok: true };
  return {
    action: "refuse",
    ok: false,
    reason: "a Worker with this name exists and its database is not this instance's",
  };
}

/** A queue as `wrangler queues info` shows it: absent, its consumers, or not known (the call failed). */
export type QueueState =
  | { kind: "absent" }
  | { kind: "unknown"; reason: string }
  | { kind: "present"; consumers: string[] };

export function queueState(ok: boolean, output: string): QueueState {
  if (!ok) {
    return /Queue "[^"]*" does not exist/.test(output)
      ? { kind: "absent" }
      : { kind: "unknown", reason: "cannot read the queue" };
  }
  const consumers = queueConsumers(output);
  return consumers ? { kind: "present", consumers } : { kind: "unknown", reason: "cannot read the queue's consumers" };
}

/** A queue may be used when nothing consumes it, or only this instance's Worker does. */
export function queueOwnership(worker: string, state: QueueState): Ownership {
  if (state.kind === "absent") return { action: "create", ok: true };
  if (state.kind === "unknown") return { action: "refuse", ok: false, reason: state.reason };
  const others = state.consumers.filter((name) => name !== worker);
  return others.length
    ? { action: "refuse", ok: false, reason: `consumed by ${others.join(", ")}` }
    : { action: state.consumers.length ? "reuse" : "claim", ok: true };
}

/**
 * The consumers in `wrangler queues info` output ("Number of Consumers: 2" and "Consumers: worker:pf-acme,..."): a
 * Worker by its name, any other kind (an HTTP pull consumer, ...) as written, so it is never taken for this
 * instance's Worker. Null when the output cannot be read, or lists fewer consumers than it counts.
 */
export function queueConsumers(output: string): string[] | null {
  const count = /^Number of Consumers:\s*(\d+)\s*$/m.exec(output);
  if (!count) return null;
  const line = /^Consumers:(.*)$/m.exec(output)?.[1] ?? "";
  const consumers = line
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => /^worker:([a-z0-9][a-z0-9-]*)$/i.exec(entry)?.[1] ?? entry);
  return consumers.length >= Number(count[1]) ? consumers : null;
}

const toml = (value: string) => JSON.stringify(value);

/**
 * The instance's own wrangler.toml for the deploy script's delegated mode: its names, its [vars] and its id.
 * Bindings and everything else come from the release's wrangler.toml (mergeSiteConfig in release.ts).
 */
export function siteConfig(manifest: InstanceManifest, d1Id: string | null): string {
  const vars: Record<string, string> = { ...manifest.vars, UPDATE_CHANNEL: manifest.vars.UPDATE_CHANNEL ?? "stable" };
  if (manifest.vars.AUTH_MODE === undefined && manifest.secrets.includes("PROVISIONING_SECRET")) {
    vars.AUTH_MODE = "managed";
  }
  if (vars.AUTH_MODE === "managed" || manifest.secrets.includes("PROVISIONING_SECRET")) {
    vars.MANAGED_INSTANCE_ID = manifest.instanceId;
  }
  const lines = [
    `name = ${toml(manifest.resources.worker)}`,
    "",
    "[[d1_databases]]",
    'binding = "DB"',
    `database_name = ${toml(manifest.resources.d1)}`,
    `database_id = ${toml(d1Id ?? "replace-with-cloudflare-d1-database-id")}`,
    "",
    "[[r2_buckets]]",
    'binding = "FILES"',
    `bucket_name = ${toml(manifest.resources.r2)}`,
    "",
    "[[queues.producers]]",
    'binding = "PROJECTFLARE_QUEUE"',
    `queue = ${toml(manifest.resources.queue)}`,
    "",
    "[vars]",
    ...Object.entries(vars)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => `${key} = ${toml(value)}`),
    "",
  ];
  return lines.join("\n");
}

/** The PROJECTFLARE_* variables that point the deploy script at this instance's resources. */
export function deployEnvironment(manifest: InstanceManifest): Record<string, string> {
  return {
    CLOUDFLARE_ACCOUNT_ID: manifest.accountId,
    PROJECTFLARE_WORKER_NAME: manifest.resources.worker,
    PROJECTFLARE_D1_NAME: manifest.resources.d1,
    PROJECTFLARE_R2_BUCKET: manifest.resources.r2,
    PROJECTFLARE_QUEUE_NAME: manifest.resources.queue,
    PROJECTFLARE_DATABASE: manifest.database,
    PROJECTFLARE_URL: manifest.url,
    ...(manifest.resources.hyperdrive ? { PROJECTFLARE_HYPERDRIVE_NAME: manifest.resources.hyperdrive } : {}),
  };
}

export const stageNames = [
  "validate",
  "inspect",
  "compatibility",
  "claim",
  "lock",
  "backup",
  "deploy",
  "secrets",
  "provision",
  "ready",
] as const;
export type StageName = (typeof stageNames)[number];
export type Stage = {
  name: StageName;
  status: "pending" | "running" | "done" | "skipped" | "failed";
  startedAt?: string;
  finishedAt?: string;
  error?: string;
  detail?: Record<string, unknown>;
};

export type InstanceResult = {
  version: 1;
  command: "plan" | "apply";
  instanceId: string | null;
  release: { tag: string; commit: string } | null;
  /** ready: answers /api/health/ready; pending: deployed, waiting for the owner to be provisioned; failed. */
  status: "planned" | "ready" | "pending" | "failed";
  resources: Record<string, unknown>;
  migration: string | null;
  versionId: string | null;
  /** The control plane's id of this run; passing the same one again resumes it (and its lock). */
  operationId: string | null;
  compatibility: Compatibility | null;
  /** D1 Time Travel bookmark taken before migrating (restore point), or null. */
  backup: { kind: "d1_time_travel"; bookmark: string } | { kind: "external"; note: string } | null;
  stages: Stage[];
};

/** Removes anything that looks like a secret value from an error before it goes into the result. */
export function redact(message: string, secrets: Record<string, string>): string {
  let text = message;
  for (const value of Object.values(secrets)) if (value.length >= 4) text = text.split(value).join("[redacted]");
  return text.replace(/(Bearer\s+)[^\s"']+/gi, "$1[redacted]").slice(0, 1000);
}

/** The overall status from the stages and the readiness answer. */
export function overallStatus(stages: Stage[], readiness: { ready: boolean; checks?: Record<string, string> } | null) {
  if (stages.some((stage) => stage.status === "failed")) return "failed" as const;
  if (readiness?.ready) return "ready" as const;
  const onlyOwnerMissing =
    readiness?.checks &&
    Object.entries(readiness.checks).every(([name, state]) =>
      name === "auth" ? state === "not_provisioned" : state === "ok" || (name === "schema" && state === "ahead"),
    );
  return onlyOwnerMissing ? ("pending" as const) : ("failed" as const);
}

/** The rows of the last statement in `wrangler d1 execute --json` output (a claim runs several), or null. */
export function lastStatementRows<T>(output: string): T[] | null {
  const start = output.indexOf("[");
  if (start < 0) return null;
  try {
    const parsed = JSON.parse(output.slice(start)) as Array<{ results?: T[]; success?: boolean }>;
    const last = parsed.at(-1);
    return !last || last.success === false ? null : (last.results ?? []);
  } catch {
    return null;
  }
}

const releaseVersion = (tag: string) =>
  tag
    .match(/^v(\d+)\.(\d+)\.(\d+)$/)
    ?.slice(1)
    .map(Number) ?? null;

/** Negative when a is older than b, 0 when equal, positive when newer; null when either is not a release tag. */
export function compareReleases(a: string, b: string): number | null {
  const x = releaseVersion(a);
  const y = releaseVersion(b);
  if (!x || !y) return null;
  for (let index = 0; index < 3; index += 1)
    if (x[index] !== y[index]) return (x[index] as number) - (y[index] as number);
  return 0;
}

const migrationNumber = (name: string | null) => (name ? Number.parseInt(name, 10) : 0);

export type Compatibility = {
  ok: boolean;
  kind: "install" | "rerun" | "upgrade" | "rollback" | "repair" | "refused";
  /** The database has migrations newer than the release: allowed (they only add), never undone. */
  schemaAhead: boolean;
  running: { version: string; build: string | null } | null;
  database: string | null;
  target: string | null;
  reason?: string;
};

/**
 * Whether the release may be deployed over what runs (docs/updates.md, "Updates from a control plane"). Newer
 * releases and re-runs go ahead; an older one only with --rollback, and the database is never downgraded; a tag
 * that now points elsewhere is refused. With the running version unreadable (a broken deploy), a fix-forward is
 * allowed when the database is not newer than the release.
 */
export function compatibility(
  input: {
    workerExists: boolean;
    running: { version: string; build: string | null } | null;
    databaseMigration: string | null;
    target: { tag: string; commit: string; migration: string | null };
  },
  options: { rollback?: boolean } = {},
): Compatibility {
  const { running, databaseMigration, target } = input;
  const schemaAhead = migrationNumber(databaseMigration) > migrationNumber(target.migration);
  const base = { schemaAhead, running, database: databaseMigration, target: target.migration };
  const refuse = (reason: string): Compatibility => ({ ...base, ok: false, kind: "refused", reason });
  if (!input.workerExists && !databaseMigration) return { ...base, ok: true, kind: "install" };
  const order = running ? compareReleases(target.tag, running.version) : null;
  if (running && order === 0) {
    return running.build && running.build !== target.commit.slice(0, 12)
      ? refuse(`${target.tag} runs as build ${running.build}, not ${target.commit.slice(0, 12)}: the tag moved`)
      : { ...base, ok: true, kind: "rerun" };
  }
  if ((order !== null && order < 0) || schemaAhead) {
    if (!options.rollback) {
      return refuse(
        order !== null && order < 0
          ? `${target.tag} is older than the running ${running?.version}: pass --rollback to deploy it`
          : "the database has migrations newer than this release: pass --rollback to run it on them",
      );
    }
    return { ...base, ok: true, kind: "rollback" };
  }
  if (order !== null && order > 0) return { ...base, ok: true, kind: "upgrade" };
  // Not readable, or not a release (a build of a branch): go forward, the database is not newer.
  return { ...base, ok: true, kind: running ? "upgrade" : "repair" };
}

// Tables of wrangler.toml the script and the deploy script provide or that need no resource.
const knownTables = new Set([
  "assets",
  "d1_databases",
  "r2_buckets",
  "queues.producers",
  "queues.consumers",
  "ratelimits",
  "ratelimits.simple",
  "hyperdrive",
  "send_email",
  "triggers",
  "vars",
  "observability",
  "placement",
  "version_metadata",
  "routes",
]);

/** Tables of the release's wrangler.toml this script does not know how to provide (a binding added later). */
export function unsupportedBindings(releaseToml: string): string[] {
  const tables = [...releaseToml.matchAll(/^\s*\[\[?\s*([a-z0-9_.]+)\s*\]\]?\s*$/gim)].map(
    (match) => match[1] as string,
  );
  return [...new Set(tables.filter((name) => !knownTables.has(name)))];
}

export const lockMinutes = 90;

/**
 * Takes the instance's operation lock for this run, in one call: free, expired or already this operation's. The
 * last statement answers who holds it.
 */
export function lockSql(operationId: string, command: string, now: Date) {
  const started = now.toISOString();
  const expires = new Date(now.getTime() + lockMinutes * 60_000).toISOString();
  const text = (value: string) => `'${value.replaceAll("'", "''")}'`;
  return (
    "CREATE TABLE IF NOT EXISTS instance_operation_lock (id TEXT PRIMARY KEY CHECK (id = 'lock'), " +
    "operation_id TEXT NOT NULL, command TEXT NOT NULL, started_at TEXT NOT NULL, expires_at TEXT NOT NULL); " +
    "INSERT INTO instance_operation_lock (id, operation_id, command, started_at, expires_at) " +
    `VALUES ('lock', ${text(operationId)}, ${text(command)}, ${text(started)}, ${text(expires)}) ` +
    "ON CONFLICT (id) DO UPDATE SET operation_id = excluded.operation_id, command = excluded.command, " +
    "started_at = excluded.started_at, expires_at = excluded.expires_at " +
    "WHERE instance_operation_lock.expires_at < excluded.started_at " +
    "OR instance_operation_lock.operation_id = excluded.operation_id; " +
    "SELECT operation_id, expires_at FROM instance_operation_lock WHERE id = 'lock'"
  );
}

export function unlockSql(operationId: string) {
  return `DELETE FROM instance_operation_lock WHERE id = 'lock' AND operation_id = '${operationId.replaceAll("'", "''")}'`;
}

export function isOperationId(value: string | null): value is string {
  return Boolean(value && /^[A-Za-z0-9_-]{8,64}$/.test(value));
}

/** The bookmark in `wrangler d1 time-travel info --json` output, or null. */
export function timeTravelBookmark(output: string): string | null {
  const start = output.indexOf("{");
  if (start < 0) return null;
  try {
    const parsed = JSON.parse(output.slice(start)) as { bookmark?: unknown };
    return typeof parsed.bookmark === "string" && parsed.bookmark ? parsed.bookmark : null;
  } catch {
    return output.match(/bookmark[^\w]+([0-9a-f-]{20,})/i)?.[1] ?? null;
  }
}

/** Whether the deployed Worker is the release: its version is the tag and its build the commit's start. */
export function runsRelease(
  answer: { version?: unknown; build?: unknown } | null,
  release: { tag: string; commit: string },
) {
  return answer?.version === release.tag && answer?.build === release.commit.slice(0, 12);
}
