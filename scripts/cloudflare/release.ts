/**
 * Pure helpers for deploying a release (docs/updates.md), kept free of I/O for test/cloudflare-release.test.ts.
 *
 * The build of an installation runs the deploy script of the installation's own repository (a copy made by the
 * deploy button, never updated). That script reads what to deploy from the database and, when it is a release,
 * fetches that release from the upstream repository at its recorded commit and hands over to the release's own
 * deploy script, with the PROJECTFLARE_* variables below. That hand-over is a contract between versions: keep it.
 */

export const upstreamRepository = "myzkey/projectflare";

/** The variables a release's deploy script gets from the script that fetched it. */
export const handOver = {
  /** "1": this script was started by another one; it deploys its own files and does not look for releases. */
  delegated: "PROJECTFLARE_DELEGATED",
  /** The installation's wrangler.toml: its names, ids, [vars] and extra tables. */
  siteConfig: "PROJECTFLARE_SITE_CONFIG",
  releaseTag: "PROJECTFLARE_RELEASE_TAG",
  sourceCommit: "PROJECTFLARE_SOURCE_COMMIT",
  /** Where to write { versionId } after a checked deploy. */
  resultFile: "PROJECTFLARE_RESULT_FILE",
} as const;

export function isCommitSha(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{40}$/.test(value);
}

export function isReleaseTag(value: unknown): value is string {
  return typeof value === "string" && /^v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(value) && value.length <= 64;
}

export type PendingUpdate = { id: string; tag: string; commit_sha: string; status: string };
export type LastRelease = { tag: string; commit_sha: string };

export type DeployTarget =
  /** An update asked for in the app. */
  | { kind: "update"; updateId: string; tag: string; commit: string }
  /** No update asked for: the release deployed last stays (a push never updates by itself). */
  | { kind: "release"; tag: string; commit: string }
  /** Nothing deployed from a release yet: the repository's own files. */
  | { kind: "checkout" };

/** What this build deploys. A request with an invalid tag or commit is refused, never fetched. */
export function chooseTarget(update: PendingUpdate | null, last: LastRelease | null): DeployTarget {
  if (update) {
    if (!isReleaseTag(update.tag) || !isCommitSha(update.commit_sha)) {
      throw new Error(`the requested update ${update.id} has an invalid tag or commit`);
    }
    return { kind: "update", updateId: update.id, tag: update.tag, commit: update.commit_sha };
  }
  if (last && isReleaseTag(last.tag) && isCommitSha(last.commit_sha)) {
    return { kind: "release", tag: last.tag, commit: last.commit_sha };
  }
  return { kind: "checkout" };
}

/** The source archive of one commit of the upstream repository: the only place release code is fetched from. */
export function sourceArchiveUrl(commit: string): string {
  if (!isCommitSha(commit)) throw new Error("not a commit sha");
  return `https://codeload.github.com/${upstreamRepository}/tar.gz/${commit}`;
}

export function tagCommitUrl(tag: string): string {
  if (!isReleaseTag(tag)) throw new Error("not a release tag");
  return `https://api.github.com/repos/${upstreamRepository}/commits/${encodeURIComponent(tag)}`;
}

/** A SQL string literal (for `wrangler d1 execute --command`, which takes no parameters). */
export function sqlString(value: string | null): string {
  if (value === null) return "NULL";
  if (value.includes("\u0000")) throw new Error("NUL in a SQL string");
  return `'${value.replace(/'/g, "''")}'`;
}

/** The rows of the first statement in `wrangler d1 execute --json` output, or null when it did not run. */
export function d1Rows<T>(output: string): T[] | null {
  const start = output.indexOf("[");
  if (start < 0) return null;
  try {
    const parsed = JSON.parse(output.slice(start)) as Array<{ results?: T[]; success?: boolean }>;
    return parsed[0]?.success === false ? null : (parsed[0]?.results ?? []);
  } catch {
    return null;
  }
}

/** A missing table means the migrations that add it have not run yet (the first deploy, or an older install). */
export function isMissingTable(output: string): boolean {
  return /no such table|relation .* does not exist/i.test(output);
}

/** The version `wrangler deploy` made live. */
export function deployedVersionId(output: string): string | null {
  return output.match(/Current Version ID:\s*([0-9a-f-]{36})/i)?.[1] ?? null;
}

/** Whether `wrangler deployments status --json` shows only this version live. */
export function isFullyDeployed(statusJson: string, versionId: string): boolean {
  try {
    const status = JSON.parse(statusJson.slice(statusJson.indexOf("{"))) as {
      versions?: Array<{ version_id?: string; percentage?: number }>;
    };
    const versions = status.versions ?? [];
    return versions.length === 1 && versions[0]?.version_id === versionId && versions[0]?.percentage === 100;
  } catch {
    return false;
  }
}

/** A response from Cloudflare Access's sign-in instead of the Worker: /api/health cannot be read from outside. */
export function isAccessSignIn(status: number, location: string | null, contentType: string | null): boolean {
  if (status >= 300 && status < 400) return Boolean(location && /\.cloudflareaccess\.com\//i.test(location));
  return status === 200 && !/json/i.test(contentType ?? "");
}

type TomlBlock = { header: string | null; name: string | null; lines: string[] };

function tomlBlocks(text: string): TomlBlock[] {
  const blocks: TomlBlock[] = [{ header: null, name: null, lines: [] }];
  for (const line of text.split("\n")) {
    const header = /^\s*(\[\[?)\s*([A-Za-z0-9_.-]+)\s*\]\]?\s*$/.exec(line);
    if (header) blocks.push({ header: line.trim(), name: header[2] ?? null, lines: [] });
    else (blocks.at(-1) as TomlBlock).lines.push(line);
  }
  return blocks;
}

/** The plain `KEY = value` entries of the [vars] table, values as written (TOML). */
export function tomlVars(text: string): Map<string, string> {
  const vars = new Map<string, string>();
  for (const block of tomlBlocks(text).filter((entry) => entry.name === "vars" && !entry.header?.startsWith("[["))) {
    for (const line of block.lines) {
      const entry = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+?)\s*$/.exec(line);
      if (entry?.[1] && entry[2]) vars.set(entry[1], entry[2]);
    }
  }
  return vars;
}

/**
 * The release's wrangler.toml with what belongs to the installation: its [vars] (they win over the release's), and
 * tables the release does not have (e.g. an uncommented [[send_email]], or [[routes]]). Names and ids come in
 * through the settings read from the installation's file, as for any deploy. A table both have is the release's:
 * a binding the release adds or changes is never lost to an old copy. The top-level keys that the deploy script
 * states unless the installation does (workers_dev, preview_urls, keep_vars: renderWranglerConfig in lib.ts), and a
 * top-level route or routes, keep the installation's value, so that `workers_dev = false` still holds after an update
 * from the app.
 */
export function mergeSiteConfig(release: string, site: string): string {
  const releaseNames = new Set(tomlBlocks(release).map((block) => block.name));
  const extra = tomlBlocks(site)
    .filter((block) => block.header && block.name && block.name !== "vars" && !releaseNames.has(block.name))
    .map((block) => [block.header, ...block.lines].join("\n").trimEnd());
  const siteVars = tomlVars(site);
  let merged = release;
  if (siteVars.size) {
    const vars = new Map([...tomlVars(release), ...siteVars]);
    const table = `[vars]\n${[...vars].map(([key, value]) => `${key} = ${value}`).join("\n")}\n`;
    merged = tomlBlocks(release)
      .filter((block) => block.name !== "vars")
      .map((block) => (block.header ? [block.header, ...block.lines] : block.lines).join("\n"))
      .join("\n");
    merged = `${merged.trimEnd()}\n\n${table}`;
  }
  const withTables = extra.length ? `${merged.trimEnd()}\n\n${extra.join("\n\n")}\n` : merged;
  return withOwnTopLevel(withTables, site);
}

/** The top-level keys the installation decides, when its wrangler.toml sets them (see mergeSiteConfig). */
const ownTopLevelKey = /^\s*(workers_dev|preview_urls|keep_vars|routes?)\s*=/;

/** The key an entry sets; `route` and `routes` are one setting (Wrangler takes one or the other). */
const ownKey = (entry: string[]) => ownTopLevelKey.exec(entry[0] ?? "")?.[1]?.replace(/^route$/, "routes");

/**
 * The lines of a top-level block as entries: one line each, except an array (e.g. `routes = [`) that goes on over
 * several lines until its brackets close.
 */
function topLevelEntries(lines: string[]): string[][] {
  const entries: string[][] = [];
  let open = 0;
  for (const line of lines) {
    if (open > 0) (entries.at(-1) as string[]).push(line);
    else entries.push([line]);
    const code = line.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, "").replace(/#.*$/, "");
    open = Math.max(0, open + (code.match(/\[/g)?.length ?? 0) - (code.match(/\]/g)?.length ?? 0));
  }
  return entries;
}

/** The config with the installation's own entries for those keys, in place of any it has for the same keys. */
function withOwnTopLevel(config: string, site: string): string {
  const own = topLevelEntries(tomlBlocks(site)[0]?.lines ?? []).filter((entry) => ownKey(entry));
  if (!own.length) return config;
  const keys = new Set(own.map(ownKey));
  const [top, ...tables] = tomlBlocks(config);
  const kept = topLevelEntries(top?.lines ?? []).filter((entry) => !keys.has(ownKey(entry) ?? ""));
  return [
    ...own.flatMap(([first = "", ...rest]) => [first.trim(), ...rest]),
    ...kept.flat(),
    ...tables.map((block) => [block.header, ...block.lines].join("\n")),
  ].join("\n");
}
