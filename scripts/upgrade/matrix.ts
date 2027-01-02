/**
 * The releases the direct-upgrade check starts from (.github/workflows/upgrade.yml): the oldest one that is checked
 * (matrix.json `oldest`), the support floor when one is stated (scripts/release/policy.json), any release named in
 * matrix.json `also` (one where compatibility turns, when there is such a one), and the newest official release
 * before this checkout. Each once. Prints them as a JSON list, and writes `from=<list>` to $GITHUB_OUTPUT.
 *
 *   node scripts/upgrade/matrix.ts
 */
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";

const stable = /^v\d+\.\d+\.\d+$/;
const versionOrder = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });

/** `released`: the tags of the commits before this one. `wanted`: the releases to check besides the newest. */
export function upgradeMatrix(released: string[], wanted: string[]): string[] {
  const tags = released.filter((tag) => stable.test(tag)).sort(versionOrder);
  const latest = tags.at(-1);
  if (!latest) throw new Error("no official release tag (vX.Y.Z) before this commit: fetch the tags");
  const missing = wanted.find((tag) => !tags.includes(tag));
  if (missing) throw new Error(`${missing} is not an official release tag before this commit`);
  return [...new Set([...wanted, latest])].sort(versionOrder);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const git = (...args: string[]) => {
    const result = spawnSync("git", args, { encoding: "utf8" });
    if (result.status !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr}`);
    return result.stdout.split("\n").filter(Boolean);
  };
  const json = <T>(path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) as T;
  // A release is upgraded from the one before it, not from itself.
  const own = new Set(git("tag", "--points-at", "HEAD"));
  const released = git("tag", "--merged", "HEAD").filter((tag) => !own.has(tag));
  const { oldest, also } = json<{ oldest: string; also: string[] }>("./matrix.json");
  const floor = json<{ supportMinimumVersion: string | null }>("../release/policy.json").supportMinimumVersion;
  const from = JSON.stringify(upgradeMatrix(released, [oldest, ...also, ...(floor ? [`v${floor}`] : [])]));
  console.log(from);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `from=${from}\n`);
}
