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
  | { kind: "unclaimed" }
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
        : { action: "refuse", ok: false, reason: "holds data but no instance claim (pass --adopt if it is this one)" };
    default:
      return { action: "refuse", ok: false, reason: holder.reason };
  }
}

/**
 * A Worker that exists is replaced only when the database it would use is this instance's: otherwise the name could
 * be another customer's Worker.
 */
export function workerOwnership(exists: boolean, database: Ownership): Ownership {
  if (!exists) return { action: "create", ok: true };
  if (database.ok && database.action === "reuse") return { action: "reuse", ok: true };
  return {
    action: "refuse",
    ok: false,
    reason: "a Worker with this name exists and its database is not this instance's",
  };
}

/** A queue may be used when nothing consumes it, or only this instance's Worker does. */
export function queueOwnership(worker: string, consumers: string[] | null): Ownership {
  if (consumers === null) return { action: "create", ok: true };
  const others = consumers.filter((name) => name !== worker);
  return others.length
    ? { action: "refuse", ok: false, reason: `consumed by ${others.join(", ")}` }
    : { action: consumers.length ? "reuse" : "claim", ok: true };
}

/** The Worker names in `wrangler queues info` output (its consumers), as far as they can be read. */
export function queueConsumers(output: string): string[] {
  const names = new Set<string>();
  for (const match of output.matchAll(/(?:script|worker)(?:_name)?["']?\s*[:=]\s*["']?([a-z0-9][a-z0-9-]*)/gi)) {
    names.add(match[1] as string);
  }
  return [...names];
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

export const stageNames = ["validate", "inspect", "claim", "deploy", "secrets", "provision", "ready"] as const;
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
