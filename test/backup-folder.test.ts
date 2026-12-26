import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { chunkRows, sha256, toJsonLines, verifyBackup, withRetries } from "../scripts/cloudflare/backup-lib";

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

/** A backup folder as the export writes it. */
function backupFolder() {
  const folder = mkdtempSync(join(tmpdir(), "pf-backup-test-"));
  folders.push(folder);
  mkdirSync(join(folder, "tables"));
  mkdirSync(join(folder, "files"));
  const users = toJsonLines([
    { id: "usr_1", email: "a@example.com" },
    { id: "usr_2", email: "b@example.com" },
  ]);
  writeFileSync(join(folder, "tables/users.jsonl"), users);
  const content = new Uint8Array([1, 2, 3]);
  writeFileSync(join(folder, "files/000001"), content);
  const index = toJsonLines([
    { key: "attachments/a.png", size: 3, contentType: "image/png", sha256: sha256(content), path: "files/000001" },
  ]);
  writeFileSync(join(folder, "files/index.jsonl"), index);
  const manifest = {
    format: "projectflare-backup",
    formatVersion: 1,
    createdAt: "2026-12-26T00:00:00.000Z",
    source: { version: "v1.2.0", build: "abc", dialect: "sqlite", migration: "0031_instance_restores.sql" },
    tables: [{ name: "users", count: 2, columns: ["id", "email"], file: "tables/users.jsonl", sha256: sha256(users) }],
    files: { count: 1, bytes: 3, index: "files/index.jsonl", sha256: sha256(index) },
    excluded: ["api_tokens"],
  };
  const writeManifest = (value: unknown) => writeFileSync(join(folder, "manifest.json"), JSON.stringify(value));
  writeManifest(manifest);
  return { folder, manifest, writeManifest };
}

describe("a backup folder", () => {
  it("is intact when every table and file matches its count and checksum", () => {
    const { folder } = backupFolder();
    expect(verifyBackup(folder)).toMatchObject({ problems: [], manifest: { formatVersion: 1 } });
  });

  it("reports a changed table, a changed file, a missing manifest and an unknown version", () => {
    const { folder, manifest, writeManifest } = backupFolder();
    writeFileSync(join(folder, "tables/users.jsonl"), toJsonLines([{ id: "usr_1", email: "evil@example.com" }]));
    writeFileSync(join(folder, "files/000001"), new Uint8Array([9, 9, 9]));
    expect(verifyBackup(folder).problems).toEqual([
      "users: checksum differs",
      "users: 1 rows, the manifest says 2",
      "file attachments/a.png: checksum differs",
    ]);
    writeManifest({ ...manifest, formatVersion: 2, tables: [{ ...manifest.tables[0], file: "../outside.jsonl" }] });
    expect(verifyBackup(folder).problems).toEqual([
      "format version 2 is not supported (expected 1)",
      "users: bad file path",
      "file attachments/a.png: checksum differs",
    ]);
    rmSync(join(folder, "manifest.json"));
    expect(verifyBackup(folder).problems).toEqual(["manifest.json is missing (unfinished export?)"]);
  });
});

describe("sending a restore", () => {
  it("splits rows by count and size, a large row alone", () => {
    const rows = Array.from({ length: 5 }, (_, index) => ({ id: index, body: "x".repeat(10) }));
    expect(chunkRows(rows, 2).map((chunk) => chunk.length)).toEqual([2, 2, 1]);
    const big = [{ body: "x".repeat(100) }, { body: "y" }, { body: "z" }];
    expect(chunkRows(big, 10, 50).map((chunk) => chunk.length)).toEqual([1, 2]);
  });

  it("retries failures on the way, but not a refusal", async () => {
    let calls = 0;
    await expect(
      withRetries(
        async () => {
          calls += 1;
          if (calls < 3) throw new Error("network");
          return "ok";
        },
        4,
        () => 0,
      ),
    ).resolves.toBe("ok");
    calls = 0;
    const refusal = Object.assign(new Error("409 instance_not_empty"), { retry: false });
    await expect(
      withRetries(
        async () => {
          calls += 1;
          throw refusal;
        },
        4,
        () => 0,
      ),
    ).rejects.toThrow("instance_not_empty");
    expect(calls).toBe(1);
  });
});
