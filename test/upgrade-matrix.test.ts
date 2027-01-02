import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildReleaseMetadata, verifiedUpgradeSources } from "../packages/core/src/domain/release-metadata";
import { readPolicy } from "../scripts/release/metadata";
import { upgradeMatrix } from "../scripts/upgrade/matrix";
import { joinResults } from "../scripts/upgrade/results";

describe("the direct-upgrade matrix", () => {
  it("is the wanted releases and the newest one, oldest first, whatever the order of the tags", () => {
    expect(upgradeMatrix(["v0.0.10", "v0.0.2", "v0.0.9", "v0.0.1"], ["v0.0.2"])).toEqual(["v0.0.2", "v0.0.10"]);
    expect(upgradeMatrix(["v0.0.1", "v0.0.2", "v0.0.3", "v0.0.4"], ["v0.0.3", "v0.0.1"])).toEqual([
      "v0.0.1",
      "v0.0.3",
      "v0.0.4",
    ]);
  });

  it("names a release once when it is wanted twice or is the newest too", () => {
    expect(upgradeMatrix(["v0.0.1", "v0.0.2"], ["v0.0.2", "v0.0.2"])).toEqual(["v0.0.2"]);
  });

  it("counts official releases only", () => {
    expect(upgradeMatrix(["v0.0.1", "v0.1.0-rc.1", "nightly"], ["v0.0.1"])).toEqual(["v0.0.1"]);
  });

  it("refuses a checkout without the tags, or without a wanted one", () => {
    expect(() => upgradeMatrix([], ["v0.0.1"])).toThrow(/fetch the tags/);
    expect(() => upgradeMatrix(["v0.0.2"], ["v0.0.1"])).toThrow(/v0\.0\.1 is not an official release tag/);
  });
});

describe("the joined result of the checks", () => {
  const commit = "a".repeat(40);
  const target = { commit, version: "0.0.6" };
  const result = (from: string, database: "d1" | "postgresql", status: "passed" | "failed") => ({
    schemaVersion: 1 as const,
    target,
    from,
    database,
    status,
    failedAt: status === "failed" ? "readiness" : null,
  });

  it("is what the release metadata generator reads: verified where both databases passed", () => {
    const joined = joinResults(
      [
        result("v0.0.5", "postgresql", "passed"),
        result("v0.0.5", "d1", "passed"),
        result("v0.0.1", "d1", "passed"),
        result("v0.0.1", "postgresql", "failed"),
        result("v0.0.3", "d1", "passed"),
      ],
      target,
    );
    expect(joined.results[0]).toEqual({ from: "v0.0.1", database: "d1", status: "passed" });
    expect(verifiedUpgradeSources(joined, { version: "0.0.6", commit })).toEqual(["0.0.5"]);
  });

  it("refuses a result of another commit", () => {
    const other = { ...result("v0.0.5", "d1", "passed"), target: { commit: "b".repeat(40), version: "0.0.6" } };
    expect(() => joinResults([other], target)).toThrow(/is of commit b/);
  });
});

describe("the oldest release checked", () => {
  it("is the same in docs/updates.md as in the matrix", () => {
    const { oldest } = JSON.parse(readFileSync("scripts/upgrade/matrix.json", "utf8")) as { oldest: string };
    expect(readFileSync("docs/updates.md", "utf8")).toContain(`The oldest release checked is **${oldest}**`);
  });

  it("is the support floor, which the matrix's result proves to the release metadata generator", () => {
    const { oldest, also } = JSON.parse(readFileSync("scripts/upgrade/matrix.json", "utf8")) as {
      oldest: string;
      also: string[];
    };
    const policy = readPolicy(JSON.parse(readFileSync("scripts/release/policy.json", "utf8")));
    expect(policy.supportMinimumVersion).toBe("0.0.5");
    expect(oldest).toBe(`v${policy.supportMinimumVersion}`);

    // The next release: every tag so far is before it, and the matrix is only the supported ones.
    const commit = "a".repeat(40);
    const matrix = upgradeMatrix(["v0.0.1", "v0.0.2", "v0.0.3", "v0.0.4", "v0.0.5"], [oldest, ...also, oldest]);
    expect(matrix).toEqual(["v0.0.5"]);
    const release = { tag: "v0.0.6", commit, packageVersion: "0.0.6", publishedAt: "2027-02-01T09:00:00Z", policy };
    const result = (status: string) => ({
      schemaVersion: 1,
      target: { commit },
      results: matrix.flatMap((from) => [
        { from, database: "d1", status: "passed" },
        { from, database: "postgresql", status },
      ]),
    });
    expect(buildReleaseMetadata({ ...release, upgradeResult: result("passed") })).toMatchObject({
      support: { minimumVersion: "0.0.5" },
      directUpgrade: { status: "verified", verifiedFrom: ["0.0.5"], minimumVersion: "0.0.5" },
    });
    // A floor that did not pass on every database is never published.
    expect(() => buildReleaseMetadata({ ...release, upgradeResult: result("failed") })).toThrow(
      /support floor 0\.0\.5/,
    );
  });
});
