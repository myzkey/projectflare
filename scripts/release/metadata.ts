/**
 * The official release metadata (docs/contracts/README.md), made by the release workflow
 * (.github/workflows/release-metadata.yml) from the release's own checkout:
 *   node scripts/release/metadata.ts generate --tag v1.2.3 --published-at <time> --out <file> [--upgrade-result <file>]
 *   node scripts/release/metadata.ts validate --tag v1.2.3 --file <file>
 * Both take the commit from the checkout (HEAD) and fail unless the tag points to it. Without --upgrade-result the
 * direct upgrade is published as "unverified".
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  buildReleaseMetadata,
  parseReleaseMetadata,
  type ReleaseMetadata,
  type ReleasePolicy,
} from "../../packages/core/src/domain/release-metadata.ts";

const root = new URL("../../", import.meta.url);

function readJson(path: string | URL, what: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`${what} cannot be read: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function readPolicy(value: unknown): ReleasePolicy {
  const policy = value as Partial<ReleasePolicy> | null;
  if (!policy || typeof policy !== "object" || !Array.isArray(policy.securityFixes)) {
    throw new Error("scripts/release/policy.json needs supportMinimumVersion and securityFixes");
  }
  const floor = policy.supportMinimumVersion ?? null;
  if (floor !== null && typeof floor !== "string") throw new Error("supportMinimumVersion is a version or null");
  return { supportMinimumVersion: floor, securityFixes: policy.securityFixes };
}

/** The metadata of the release `tag` at `commit`; `upgradeResultFile` is the upgrade CI's result, when there is one. */
export function generate(input: {
  tag: string;
  commit: string;
  publishedAt: string;
  upgradeResultFile?: string;
}): ReleaseMetadata {
  const pkg = readJson(new URL("package.json", root), "package.json") as { version: string };
  const hasResult = input.upgradeResultFile !== undefined && existsSync(input.upgradeResultFile);
  return buildReleaseMetadata({
    tag: input.tag,
    commit: input.commit,
    packageVersion: pkg.version,
    publishedAt: input.publishedAt,
    policy: readPolicy(readJson(new URL("scripts/release/policy.json", root), "scripts/release/policy.json")),
    ...(hasResult ? { upgradeResult: readJson(input.upgradeResultFile as string, "the upgrade result") } : {}),
  });
}

/** Throws unless the file holds valid metadata of the release `tag` at `commit`. */
export function validate(file: string, release: { tag: string; commit: string }): ReleaseMetadata {
  const parsed = parseReleaseMetadata(readJson(file, file), { tag: release.tag, commitSha: release.commit });
  if (parsed.status !== "ok") throw new Error(`${file} is not valid metadata of ${release.tag} (${parsed.status})`);
  return parsed.metadata;
}

function git(...args: string[]): string {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
}

/** The commit checked out, which must be the one the tag points to. */
function releaseCommit(tag: string): string {
  const head = git("rev-parse", "HEAD");
  const tagged = git("rev-parse", "--verify", `refs/tags/${tag}^{commit}`);
  if (head !== tagged) throw new Error(`${tag} points to ${tagged}, but ${head} is checked out`);
  return head;
}

function main(argv: string[]): void {
  const [command, ...rest] = argv;
  const options = new Map<string, string>();
  for (let index = 0; index < rest.length; index += 2) {
    const [name, value] = [rest[index], rest[index + 1]];
    if (!name?.startsWith("--") || value === undefined) throw new Error(`unexpected argument ${name}`);
    options.set(name.slice(2), value);
  }
  const need = (name: string) => {
    const value = options.get(name);
    if (!value) throw new Error(`--${name} is required`);
    return value;
  };
  const tag = need("tag");
  const commit = releaseCommit(tag);
  if (command === "generate") {
    const upgradeResultFile = options.get("upgrade-result");
    const metadata = generate({
      tag,
      commit,
      // GitHub sends seconds (2027-01-02T03:04:05Z), which the contract accepts as they are.
      publishedAt: need("published-at"),
      ...(upgradeResultFile ? { upgradeResultFile } : {}),
    });
    writeFileSync(need("out"), `${JSON.stringify(metadata, null, 2)}\n`);
    console.log(`release metadata of ${tag} (${commit}): direct upgrade ${metadata.directUpgrade.status}`);
  } else if (command === "validate") {
    validate(need("file"), { tag, commit });
    console.log(`valid release metadata of ${tag} (${commit})`);
  } else {
    throw new Error("usage: metadata.ts generate|validate --tag <tag> …");
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
