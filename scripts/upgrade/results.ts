/**
 * The results of the direct-upgrade checks (check.ts), as files in upgrade-results/:
 *   <database>-<tag>.json         one check: { schemaVersion, target, from, database, status, failedAt }
 *   upgrade-compatibility.json    all of them, joined by `node scripts/upgrade/results.ts`:
 *     { "schemaVersion": 1, "target": { "commit": "<40 hex>", "version": "0.0.6" },
 *       "results": [{ "from": "v0.0.5", "database": "d1" | "postgresql", "status": "passed" | "failed" }] }
 * The joined file is the release metadata generator's --upgrade-result (scripts/release/metadata.ts,
 * verifiedUpgradeSources in packages/core/src/domain/release-metadata.ts). `target` is the commit that was checked.
 * A release that is not in `results` was not checked.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

export type CheckedDatabase = "d1" | "postgres";
type Target = { commit: string | null; version: string };
type Result = {
  schemaVersion: 1;
  target: Target;
  from: string;
  database: "d1" | "postgresql";
  status: "passed" | "failed";
  failedAt: string | null;
};

const directory = "upgrade-results";

function target(): Target {
  const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
  const head = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" });
  return { commit: head.status === 0 ? head.stdout.trim() : null, version };
}

/** Writes one check's result and returns the file's path. `failedAt` is the step that failed, null when it passed. */
export function writeResult(check: { from: string; database: CheckedDatabase; failedAt: string | null }) {
  mkdirSync(directory, { recursive: true });
  const file = `${directory}/${check.database}-${check.from}.json`;
  const result: Result = {
    schemaVersion: 1,
    target: target(),
    from: check.from,
    database: check.database === "postgres" ? "postgresql" : "d1",
    status: check.failedAt === null ? "passed" : "failed",
    failedAt: check.failedAt,
  };
  writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);
  return file;
}

/** The checks' results as one file. Results of another commit than `of` are refused: they prove nothing about it. */
export function joinResults(results: Result[], of: Target) {
  const other = results.find((result) => result.target.commit !== of.commit);
  if (other) throw new Error(`the result of ${other.from} on ${other.database} is of commit ${other.target.commit}`);
  const order = (a: Result, b: Result) =>
    a.from.localeCompare(b.from, "en", { numeric: true }) || a.database.localeCompare(b.database);
  return {
    schemaVersion: 1,
    target: of,
    results: [...results].sort(order).map(({ from, database, status }) => ({ from, database, status })),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const results = readdirSync(directory)
    .filter((name) => /^(d1|postgres)-v\d+\.\d+\.\d+\.json$/.test(name))
    .map((name) => JSON.parse(readFileSync(`${directory}/${name}`, "utf8")) as Result);
  const joined = joinResults(results, target());
  writeFileSync(`${directory}/upgrade-compatibility.json`, `${JSON.stringify(joined, null, 2)}\n`);
  console.log(JSON.stringify(joined, null, 2));
}
