import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildReleaseMetadata,
  parseReleaseMetadata,
  readReleaseMetadata,
  releaseMetadataSchemaVersion,
  securitySeverities,
  verifiedUpgradeSources,
} from "../packages/core/src/domain/release-metadata";
import { generate, readPolicy, validate } from "../scripts/release/metadata";

const contracts = new URL("../docs/contracts/", import.meta.url);
const json = (name: string) => JSON.parse(readFileSync(new URL(name, contracts), "utf8")) as Record<string, any>;
const example = () => json("release-metadata.v1.example.json");
const commit = "0123456789abcdef0123456789abcdef01234567";
const release = { tag: "v0.1.2", commitSha: commit };
const statusOf = (change: (document: Record<string, any>) => void, of = release) => {
  const document = example();
  change(document);
  return parseReleaseMetadata(document, of).status;
};

describe("the release metadata contract", () => {
  it("accepts the published examples for their own release", () => {
    for (const name of ["release-metadata.v1.example.json", "release-metadata.v1.unverified.example.json"]) {
      const parsed = parseReleaseMetadata(json(name), release);
      expect(parsed.status).toBe("ok");
      expect(parsed.metadata).toEqual(json(name));
    }
  });

  it("keeps the schema and the reader in step", () => {
    const schema = json("release-metadata.v1.schema.json");
    expect(schema.properties.schemaVersion.const).toBe(releaseMetadataSchemaVersion);
    expect([...schema.required].sort()).toEqual(Object.keys(example()).sort());
    expect(Object.keys(schema.properties).sort()).toEqual(Object.keys(example()).sort());
    expect(schema.properties.securityFixes.items.properties.severity.enum).toEqual([...securitySeverities]);
    // Every required field is needed by the reader too.
    for (const field of schema.required as string[]) {
      expect(statusOf((document) => delete document[field])).not.toBe("ok");
    }
    for (const field of schema.properties.directUpgrade.required as string[]) {
      if (field === "minimumVersion") continue;
      expect(statusOf((document) => delete document.directUpgrade[field])).toBe("invalid");
    }
  });

  it("tells a document of another release, channel or schema version from a broken one", () => {
    expect(statusOf(() => {}, { tag: "v0.1.3", commitSha: commit })).toBe("mismatch");
    expect(statusOf(() => {}, { tag: "v0.1.2", commitSha: "f".repeat(40) })).toBe("mismatch");
    expect(statusOf((document) => (document.repository = "someone/fork"))).toBe("mismatch");
    expect(statusOf((document) => (document.version = "0.1.3"))).toBe("mismatch");
    expect(statusOf((document) => (document.channel = "beta"))).toBe("not_stable");
    expect(statusOf((document) => (document.schemaVersion = 2))).toBe("unsupported_schema");
    expect(statusOf((document) => (document.schemaVersion = "1"))).toBe("invalid");
    expect(parseReleaseMetadata(null, release).status).toBe("invalid");
    expect(parseReleaseMetadata([], release).status).toBe("invalid");
  });

  it("rejects values the contract does not allow, and ignores fields it does not know", () => {
    expect(statusOf((document) => (document.build = "000000000000"))).toBe("invalid");
    expect(statusOf((document) => (document.publishedAt = "yesterday"))).toBe("invalid");
    expect(statusOf((document) => (document.releaseNotesUrl = "https://evil.example/notes"))).toBe("invalid");
    expect(statusOf((document) => (document.support.minimumVersion = "9.0.0"))).toBe("invalid");
    expect(statusOf((document) => (document.directUpgrade.verifiedFrom = ["0.1.2"]))).toBe("invalid");
    expect(statusOf((document) => (document.directUpgrade.verifiedFrom = ["0.1.1", "0.1.0"]))).toBe("invalid");
    expect(statusOf((document) => (document.directUpgrade.status = "unverified"))).toBe("invalid");
    expect(statusOf((document) => (document.directUpgrade.minimumVersion = "0.1.1"))).toBe("invalid");
    expect(statusOf((document) => (document.securityFixes[0].severity = "scary"))).toBe("invalid");
    expect(statusOf((document) => (document.securityFixes[0].fixedIn = "0.2.0"))).toBe("invalid");
    expect(statusOf((document) => (document.securityFixes[0].url = "javascript:alert(1)"))).toBe("invalid");
    expect(statusOf((document) => (document.securityFixes = "none"))).toBe("invalid");
    expect(statusOf((document) => (document.later = { anything: true }))).toBe("ok");
  });

  it("passes on what could not be fetched without reading anything into it", () => {
    for (const state of ["missing", "unavailable", "invalid"] as const) {
      expect(readReleaseMetadata({ state }, release)).toEqual({ status: state, metadata: null });
    }
    expect(readReleaseMetadata({ state: "fetched", value: example() }, release).status).toBe("ok");
  });
});

describe("the release metadata generator", () => {
  const policy = { supportMinimumVersion: null, securityFixes: [] };
  const input = { tag: "v0.1.2", commit, packageVersion: "0.1.2", publishedAt: "2027-02-01T09:00:00Z", policy };
  const result = (results: Array<[string, string, string]>, target = commit) => ({
    schemaVersion: 1,
    target: { commit: target },
    results: results.map(([from, database, status]) => ({ from, database, status })),
  });

  it("writes unverified without an upgrade result", () => {
    const metadata = buildReleaseMetadata(input);
    expect(metadata.directUpgrade).toEqual({ status: "unverified", verifiedFrom: [], minimumVersion: null });
    expect(metadata.support).toEqual({ minimumVersion: null });
    expect(metadata).toMatchObject({ tag: "v0.1.2", version: "0.1.2", commit, build: commit.slice(0, 12) });
    expect(parseReleaseMetadata(JSON.parse(JSON.stringify(metadata)), release).status).toBe("ok");
  });

  it("publishes only the versions that passed on every database", () => {
    const upgradeResult = result([
      ["v0.1.1", "d1", "passed"],
      ["v0.1.1", "postgresql", "passed"],
      ["v0.1.0", "d1", "passed"],
      ["v0.0.9", "d1", "passed"],
      ["v0.0.9", "postgresql", "failed"],
      ["v0.0.8", "postgresql", "passed"],
      ["v0.0.8", "d1", "passed"],
    ]);
    expect(buildReleaseMetadata({ ...input, upgradeResult }).directUpgrade).toEqual({
      status: "verified",
      verifiedFrom: ["0.0.8", "0.1.1"],
      minimumVersion: "0.0.8",
    });
    // Nothing passed: unverified, not an error.
    const none = result([["v0.1.1", "d1", "failed"]]);
    expect(buildReleaseMetadata({ ...input, upgradeResult: none }).directUpgrade.status).toBe("unverified");
  });

  it("refuses a result of another commit, one it cannot read, and a floor the result does not prove", () => {
    const passed = result([
      ["v0.1.1", "d1", "passed"],
      ["v0.1.1", "postgresql", "passed"],
    ]);
    expect(() =>
      buildReleaseMetadata({ ...input, upgradeResult: { ...passed, target: { commit: "f".repeat(40) } } }),
    ).toThrow(/not made for the commit/);
    expect(() => verifiedUpgradeSources({ schemaVersion: 2 }, { version: "0.1.2", commit })).toThrow(/schemaVersion/);
    expect(() => buildReleaseMetadata({ ...input, upgradeResult: result([["v0.1.1", "mysql", "passed"]]) })).toThrow(
      /cannot be read/,
    );
    expect(() => buildReleaseMetadata({ ...input, upgradeResult: result([["v0.1.2", "d1", "passed"]]) })).toThrow(
      /not older/,
    );
    const floor = { supportMinimumVersion: "0.1.0", securityFixes: [] };
    expect(() => buildReleaseMetadata({ ...input, policy: floor, upgradeResult: passed })).toThrow(/support floor/);
    expect(
      buildReleaseMetadata({ ...input, policy: { ...floor, supportMinimumVersion: "0.1.1" }, upgradeResult: passed }),
    ).toMatchObject({ support: { minimumVersion: "0.1.1" } });
  });

  it("refuses a tag that is not a stable release of this package version, and a bad policy", () => {
    expect(() => buildReleaseMetadata({ ...input, tag: "v0.1.2-beta.1" })).toThrow(/stable release tag/);
    expect(() => buildReleaseMetadata({ ...input, tag: "0.1.2" })).toThrow(/stable release tag/);
    expect(() => buildReleaseMetadata({ ...input, packageVersion: "0.1.1" })).toThrow(/package.json/);
    expect(() => buildReleaseMetadata({ ...input, commit: "abc" })).toThrow(/commit/);
    const fix = { id: "GHSA-1", severity: "high", fixedIn: "0.3.0", url: "https://github.com/myzkey/projectflare/x" };
    expect(() => buildReleaseMetadata({ ...input, policy: { ...policy, securityFixes: [fix] } })).toThrow(/invalid/);
    expect(() => readPolicy({ supportMinimumVersion: null })).toThrow(/policy.json/);
  });

  it("generates from the repository's own package.json and policy, and validates what it wrote", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
    const tag = `v${pkg.version}`;
    const dir = mkdtempSync(join(tmpdir(), "pf-release-metadata-"));
    const file = join(dir, "release-metadata.json");
    // A result file that is named but does not exist counts as no result.
    const metadata = generate({ tag, commit, publishedAt: "2027-02-01T09:00:00Z", upgradeResultFile: join(dir, "no") });
    expect(metadata.directUpgrade.status).toBe("unverified");
    writeFileSync(file, JSON.stringify(metadata));
    expect(validate(file, { tag, commit })).toEqual(metadata);
    expect(() => validate(file, { tag, commit: "f".repeat(40) })).toThrow(/mismatch/);
    writeFileSync(file, "{ not json");
    expect(() => validate(file, { tag, commit })).toThrow(/cannot be read/);
  });

  it("fails from the command line when the tag does not point to the checkout", () => {
    const run = () =>
      execFileSync(
        process.execPath,
        ["scripts/release/metadata.ts", "generate", "--tag", "v0.0.0-none", "--published-at", "x", "--out", "x"],
        { cwd: new URL("../", import.meta.url), stdio: "pipe" },
      );
    expect(run).toThrow(/points to|unknown revision|Needed a single revision/);
  });
});
