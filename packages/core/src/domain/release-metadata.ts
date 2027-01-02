/**
 * The official release metadata: the JSON file `release-metadata.json` attached to a GitHub Release of the upstream
 * repository (docs/contracts/release-metadata.v1.schema.json). It says what the release supports, which versions
 * were proven to update to it directly, and which versions known security fixes concern. Nothing here is trusted
 * before `parseReleaseMetadata` accepted it for the release it was attached to.
 *
 * This file imports nothing, so that the release workflow's generator (scripts/release/metadata.ts) runs it as it is.
 */

/** The only repository releases, their metadata and source code are taken from. */
export const upstreamRepository = "myzkey/projectflare";

/** The name of the asset on the GitHub Release. */
export const releaseMetadataAsset = "release-metadata.json";

/** The schema version this code reads. Another one is reported as unsupported, never guessed at. */
export const releaseMetadataSchemaVersion = 1;

/** A metadata file is small; anything larger is not read. */
export const releaseMetadataMaxBytes = 64 * 1024;

export const securitySeverities = ["low", "moderate", "high", "critical"] as const;
export type SecuritySeverity = (typeof securitySeverities)[number];

export const upgradeDatabases = ["d1", "postgresql"] as const;
export type UpgradeDatabase = (typeof upgradeDatabases)[number];

export type SecurityFix = {
  /** The advisory's id, for example GHSA-xxxx-xxxx-xxxx. */
  id: string;
  severity: SecuritySeverity;
  /** The first version with the fix: versions before it are concerned. */
  fixedIn: string;
  /** The first version concerned; null when every version before `fixedIn` is. */
  introducedIn: string | null;
  url: string;
};

export type ReleaseMetadata = {
  schemaVersion: typeof releaseMetadataSchemaVersion;
  repository: typeof upstreamRepository;
  tag: string;
  version: string;
  commit: string;
  build: string;
  channel: "stable";
  publishedAt: string;
  releaseNotesUrl: string;
  /** The oldest version still supported when this release was published; null when none was stated. */
  support: { minimumVersion: string | null };
  /**
   * The versions the upgrade CI updated to this release directly, on every database. "unverified" (no version) when
   * the release was published without that result: nothing is promised then.
   */
  directUpgrade: { status: "verified" | "unverified"; verifiedFrom: string[]; minimumVersion: string | null };
  securityFixes: SecurityFix[];
};

/**
 * What is known about the metadata of the latest release:
 * - ok: attached, read and valid for the release's tag and commit;
 * - missing: the release has no metadata (every release up to v0.0.5);
 * - unavailable: it is attached but could not be downloaded;
 * - invalid: not JSON, too large, or not what the contract says;
 * - unsupported_schema: a schema version this build does not read;
 * - mismatch: written for another repository, tag, version or commit;
 * - not_stable: written for a channel other than stable.
 */
export const releaseMetadataStatuses = [
  "ok",
  "missing",
  "unavailable",
  "invalid",
  "unsupported_schema",
  "mismatch",
  "not_stable",
] as const;
export type ReleaseMetadataStatus = (typeof releaseMetadataStatuses)[number];

export function isReleaseMetadataStatus(value: unknown): value is ReleaseMetadataStatus {
  return releaseMetadataStatuses.some((status) => status === value);
}

/** What the adapter found on the release, before validation. */
export type RawReleaseMetadata =
  | { state: "missing" }
  | { state: "unavailable" }
  | { state: "invalid" }
  | { state: "fetched"; value: unknown };

const stableVersion = /^(\d+)\.(\d+)\.(\d+)$/;
const commitSha = /^[0-9a-f]{40}$/;

/** A stable version such as 1.2.3: no `v`, no pre-release. */
export function isStableVersion(value: unknown): value is string {
  return typeof value === "string" && value.length <= 32 && stableVersion.test(value);
}

/** The stable version a tag or version names (`v1.2.3` or `1.2.3`); null for a pre-release or anything else. */
export function stableVersionOf(tagOrVersion: string | null | undefined): string | null {
  const version = tagOrVersion?.replace(/^v/, "") ?? "";
  return isStableVersion(version) ? version : null;
}

/** Negative when `a` is older than `b`, 0 when equal. Both are stable versions. */
export function compareStableVersions(a: string, b: string): number {
  const left = stableVersion.exec(a);
  const right = stableVersion.exec(b);
  for (let index = 1; index <= 3; index += 1) {
    const difference = Number(left?.[index] ?? 0) - Number(right?.[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTimestamp(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(value) &&
    !Number.isNaN(Date.parse(value))
  );
}

/** A page of the upstream repository on github.com: the only place a link of the metadata may lead. */
function isUpstreamUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 300 &&
    value.startsWith(`https://github.com/${upstreamRepository}/`) &&
    /^[\x21-\x7e]+$/.test(value)
  );
}

function parseSecurityFix(value: unknown, version: string): SecurityFix | null {
  if (!isRecord(value)) return null;
  const { id, severity, fixedIn, introducedIn = null, url } = value;
  if (typeof id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id)) return null;
  const known = securitySeverities.find((item) => item === severity);
  if (!known || !isStableVersion(fixedIn) || !isUpstreamUrl(url)) return null;
  // A fix of a later release cannot be known by this one.
  if (compareStableVersions(fixedIn, version) > 0) return null;
  if (introducedIn !== null && (!isStableVersion(introducedIn) || compareStableVersions(introducedIn, fixedIn) >= 0)) {
    return null;
  }
  return { id, severity: known, fixedIn, introducedIn, url };
}

function parseDirectUpgrade(value: unknown, version: string): ReleaseMetadata["directUpgrade"] | null {
  if (!isRecord(value) || !Array.isArray(value.verifiedFrom) || value.verifiedFrom.length > 200) return null;
  const verifiedFrom: string[] = [];
  for (const from of value.verifiedFrom) {
    // Only an older version updates to this one, and each is listed once, oldest first.
    if (!isStableVersion(from) || compareStableVersions(from, version) >= 0) return null;
    const previous = verifiedFrom.at(-1);
    if (previous !== undefined && compareStableVersions(previous, from) >= 0) return null;
    verifiedFrom.push(from);
  }
  const minimumVersion = verifiedFrom[0] ?? null;
  if ((value.minimumVersion ?? null) !== minimumVersion) return null;
  if (value.status === "verified" && verifiedFrom.length > 0)
    return { status: "verified", verifiedFrom, minimumVersion };
  if (value.status === "unverified" && verifiedFrom.length === 0) {
    return { status: "unverified", verifiedFrom, minimumVersion };
  }
  return null;
}

export type ParsedReleaseMetadata =
  | { status: "ok"; metadata: ReleaseMetadata }
  | { status: Exclude<ReleaseMetadataStatus, "ok" | "missing" | "unavailable">; metadata: null };

/**
 * Accepts a metadata document for one release only: the repository, tag, version and commit must be that release's.
 * Fields this version does not know are ignored (a later minor addition to schema version 1); a field it knows with
 * a value the contract does not allow makes the whole document invalid, so that nothing half-read is shown.
 */
export function parseReleaseMetadata(
  value: unknown,
  release: { tag: string; commitSha: string },
): ParsedReleaseMetadata {
  const fail = (status: Exclude<ReleaseMetadataStatus, "ok" | "missing" | "unavailable">) =>
    ({ status, metadata: null }) as const;
  if (!isRecord(value) || !Number.isInteger(value.schemaVersion)) return fail("invalid");
  if (value.schemaVersion !== releaseMetadataSchemaVersion) return fail("unsupported_schema");

  const { tag, version, commit, build, channel, publishedAt, releaseNotesUrl, support, securityFixes } = value;
  if (typeof tag !== "string" || typeof commit !== "string" || typeof channel !== "string") return fail("invalid");
  if (!isStableVersion(version) || !commitSha.test(commit)) return fail("invalid");
  if (value.repository !== upstreamRepository || tag !== release.tag || commit !== release.commitSha) {
    return fail("mismatch");
  }
  if (stableVersionOf(tag) !== version) return fail("mismatch");
  if (channel !== "stable") return fail("not_stable");
  if (build !== commit.slice(0, 12) || !isTimestamp(publishedAt) || !isUpstreamUrl(releaseNotesUrl)) {
    return fail("invalid");
  }

  if (!isRecord(support)) return fail("invalid");
  const supportMinimum = support.minimumVersion ?? null;
  if (
    supportMinimum !== null &&
    (!isStableVersion(supportMinimum) || compareStableVersions(supportMinimum, version) > 0)
  ) {
    return fail("invalid");
  }

  const directUpgrade = parseDirectUpgrade(value.directUpgrade, version);
  if (!directUpgrade) return fail("invalid");

  if (!Array.isArray(securityFixes) || securityFixes.length > 500) return fail("invalid");
  const fixes: SecurityFix[] = [];
  for (const item of securityFixes) {
    const fix = parseSecurityFix(item, version);
    if (!fix) return fail("invalid");
    fixes.push(fix);
  }

  return {
    status: "ok",
    metadata: {
      schemaVersion: releaseMetadataSchemaVersion,
      repository: upstreamRepository,
      tag,
      version,
      commit,
      build,
      channel,
      publishedAt,
      releaseNotesUrl,
      support: { minimumVersion: supportMinimum },
      directUpgrade,
      securityFixes: fixes,
    },
  };
}

/** Validates what the adapter found on a release. */
export function readReleaseMetadata(
  raw: RawReleaseMetadata,
  release: { tag: string; commitSha: string },
): { status: ReleaseMetadataStatus; metadata: ReleaseMetadata | null } {
  if (raw.state !== "fetched") return { status: raw.state, metadata: null };
  return parseReleaseMetadata(raw.value, release);
}

/**
 * What the official metadata says about the version that runs. Every part is "unknown" (security: null) without
 * valid metadata, and when what runs is not an official stable release: nothing is assumed then.
 */
export type ReleaseAssessment = {
  /** The stable version that runs; null for a build of the repository's own files or a pre-release. */
  version: string | null;
  /** Out of support means no more fixes. It is a statement about maintenance, not a block and not "unsafe". */
  support: "supported" | "unsupported" | "unknown";
  /** The known security fixes the running version lacks (empty: none known); null when unknown. */
  securityFixes: SecurityFix[] | null;
  /** Whether updating from the running version straight to the release was tested by the upgrade CI. */
  directUpgrade: "verified" | "unverified" | "unknown";
};

export function assessRunningVersion(runningTag: string | null, metadata: ReleaseMetadata | null): ReleaseAssessment {
  const version = stableVersionOf(runningTag);
  if (!version || !metadata) {
    return { version, support: "unknown", securityFixes: null, directUpgrade: "unknown" };
  }
  const floor = metadata.support.minimumVersion;
  return {
    version,
    support: floor === null ? "unknown" : compareStableVersions(version, floor) < 0 ? "unsupported" : "supported",
    securityFixes: metadata.securityFixes.filter(
      (fix) =>
        compareStableVersions(version, fix.fixedIn) < 0 &&
        (fix.introducedIn === null || compareStableVersions(version, fix.introducedIn) >= 0),
    ),
    directUpgrade: metadata.directUpgrade.verifiedFrom.includes(version) ? "verified" : "unverified",
  };
}

/**
 * The result file of the upgrade CI (issue #406), the generator's input:
 *   { "schemaVersion": 1, "target": { "commit": "<40 hex>" },
 *     "results": [{ "from": "v0.0.5", "database": "d1" | "postgresql", "status": "passed" | "failed" }] }
 * A version counts as verified only when it passed on every database, for exactly the commit being released.
 */
export function verifiedUpgradeSources(result: unknown, release: { version: string; commit: string }): string[] {
  if (!isRecord(result) || result.schemaVersion !== 1) throw new Error("the upgrade result has no schemaVersion 1");
  if (!isRecord(result.target) || result.target.commit !== release.commit) {
    throw new Error("the upgrade result was not made for the commit being released");
  }
  if (!Array.isArray(result.results)) throw new Error("the upgrade result has no results");
  const passed = new Map<string, Set<string>>();
  const failed = new Set<string>();
  for (const entry of result.results) {
    if (!isRecord(entry)) throw new Error("the upgrade result has an entry that is not an object");
    const from = typeof entry.from === "string" ? stableVersionOf(entry.from) : null;
    const database = upgradeDatabases.find((item) => item === entry.database);
    if (!from || !database || (entry.status !== "passed" && entry.status !== "failed")) {
      throw new Error(`the upgrade result has an entry that cannot be read: ${JSON.stringify(entry).slice(0, 200)}`);
    }
    if (compareStableVersions(from, release.version) >= 0) {
      throw new Error(`the upgrade result starts from ${from}, which is not older than ${release.version}`);
    }
    if (entry.status === "failed") failed.add(from);
    else passed.set(from, (passed.get(from) ?? new Set()).add(database));
  }
  return [...passed.entries()]
    .filter(([from, databases]) => !failed.has(from) && upgradeDatabases.every((database) => databases.has(database)))
    .map(([from]) => from)
    .sort(compareStableVersions);
}

/** What the maintainers state by hand for a release (scripts/release/policy.json). */
export type ReleasePolicy = { supportMinimumVersion: string | null; securityFixes: unknown[] };

/**
 * Builds the metadata of a release. Without an upgrade result the direct upgrade is "unverified". A support floor
 * that the given upgrade result does not prove is refused: the published range never promises more than was tested.
 */
export function buildReleaseMetadata(input: {
  tag: string;
  commit: string;
  packageVersion: string;
  publishedAt: string;
  policy: ReleasePolicy;
  upgradeResult?: unknown;
}): ReleaseMetadata {
  const version = stableVersionOf(input.tag);
  if (!version || input.tag !== `v${version}`) throw new Error(`${input.tag} is not a stable release tag (vX.Y.Z)`);
  if (input.packageVersion !== version) {
    throw new Error(`package.json says ${input.packageVersion}, the tag says ${version}`);
  }
  if (!commitSha.test(input.commit)) throw new Error("the commit is not a full commit id");
  const verifiedFrom =
    input.upgradeResult === undefined
      ? []
      : verifiedUpgradeSources(input.upgradeResult, { version, commit: input.commit });
  const supportMinimum = input.policy.supportMinimumVersion;
  if (supportMinimum !== null && input.upgradeResult !== undefined && !verifiedFrom.includes(supportMinimum)) {
    throw new Error(`the support floor ${supportMinimum} did not pass the upgrade CI on every database`);
  }
  const draft = {
    schemaVersion: releaseMetadataSchemaVersion,
    repository: upstreamRepository,
    tag: input.tag,
    version,
    commit: input.commit,
    build: input.commit.slice(0, 12),
    channel: "stable",
    publishedAt: input.publishedAt,
    releaseNotesUrl: `https://github.com/${upstreamRepository}/releases/tag/${input.tag}`,
    support: { minimumVersion: supportMinimum },
    directUpgrade: {
      status: verifiedFrom.length > 0 ? "verified" : "unverified",
      verifiedFrom,
      minimumVersion: verifiedFrom[0] ?? null,
    },
    securityFixes: input.policy.securityFixes,
  };
  const parsed = parseReleaseMetadata(draft, { tag: input.tag, commitSha: input.commit });
  if (parsed.status !== "ok") throw new Error(`the metadata would not be accepted (${parsed.status})`);
  return parsed.metadata;
}
