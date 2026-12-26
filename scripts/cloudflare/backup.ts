/**
 * Backs up an instance into a folder and restores it into an empty instance (docs/backup.md), without questions:
 *
 *   node scripts/cloudflare/backup.ts export  --url https://… --out ./backup [--result result.json]
 *   node scripts/cloudflare/backup.ts verify  --in ./backup [--result result.json]
 *   node scripts/cloudflare/backup.ts restore --url https://… --in ./backup [--restore-id <id>] [--result result.json]
 *
 * The instance's provisioning secret comes from PROJECTFLARE_SECRET_PROVISIONING_SECRET. An export needs the instance
 * read-only (docs/limits.md); a restore needs an instance nobody has used, and is resumed by running it again with
 * the same --restore-id. The result is JSON on stdout (or --result) and never holds the secret.
 */
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type BackupFileEntry,
  type BackupManifest,
  chunkRows,
  fromJsonLines,
  sha256,
  toJsonLines,
  verifyBackup,
  withRetries,
} from "./backup-lib.ts";

const command = process.argv[2];
const arg = (name: string) => {
  const index = process.argv.indexOf(`--${name}`);
  return index > 0 ? (process.argv[index + 1] ?? null) : null;
};
const secret = process.env.PROJECTFLARE_SECRET_PROVISIONING_SECRET?.trim() ?? "";
const result: Record<string, unknown> & { stages: Record<string, unknown>[] } = {
  version: 1,
  command,
  status: "failed",
  stages: [],
};
const log = (message: string) => console.error(`[projectflare backup] ${message}`);

async function stage<T>(name: string, work: () => Promise<T>): Promise<T> {
  const entry: Record<string, unknown> = { name, status: "running", startedAt: new Date().toISOString() };
  result.stages.push(entry);
  try {
    const value = await work();
    entry.status = "done";
    return value;
  } catch (error) {
    entry.status = "failed";
    entry.error = (error instanceof Error ? error.message : String(error)).split(secret || "\0").join("[redacted]");
    throw error;
  } finally {
    entry.finishedAt = new Date().toISOString();
  }
}

function baseUrl() {
  const url = arg("url");
  if (!url || !url.startsWith("https://")) throw new Error("--url must be the instance's https URL");
  if (!secret) throw new Error("set PROJECTFLARE_SECRET_PROVISIONING_SECRET");
  return url.replace(/\/$/, "");
}

async function request(path: string, init: RequestInit = {}) {
  return withRetries(async () => {
    const response = await fetch(`${baseUrl()}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${secret}`, ...init.headers },
      signal: AbortSignal.timeout(120_000),
    });
    if (response.ok) return response;
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    const error = new Error(`${init.method ?? "GET"} ${path} answered ${response.status} ${JSON.stringify(body)}`);
    // A refusal (4xx) is the same on every try.
    (error as { retry?: boolean }).retry = response.status >= 500;
    throw error;
  });
}

const getJson = async <T>(path: string) => (await (await request(path)).json()) as T;
const postJson = async <T>(path: string, body: unknown) =>
  (await (
    await request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
  ).json()) as T;

async function exportBackup() {
  const out = arg("out");
  if (!out) throw new Error("--out is required");
  mkdirSync(join(out, "tables"), { recursive: true });
  mkdirSync(join(out, "files"), { recursive: true });
  const live = await stage("manifest", () =>
    getJson<
      Omit<BackupManifest, "tables" | "files"> & {
        tables: { name: string; count: number; columns: string[] }[];
        files: { count: number; bytes: number };
      }
    >("/api/system/backup/manifest"),
  );
  const tables = await stage("tables", async () => {
    const entries = [];
    for (const table of live.tables) {
      const rows: unknown[] = [];
      for (let offset: number | null = 0; offset !== null;) {
        const page: { rows: unknown[]; next: number | null } = await getJson(
          `/api/system/backup/tables/${table.name}?offset=${offset}`,
        );
        rows.push(...page.rows);
        offset = page.next;
      }
      if (rows.length !== table.count)
        throw new Error(`${table.name}: read ${rows.length} rows, expected ${table.count}`);
      const text = toJsonLines(rows);
      const file = `tables/${table.name}.jsonl`;
      writeFileSync(join(out, file), text);
      entries.push({ ...table, file, sha256: sha256(text) });
    }
    return entries;
  });
  const files = await stage("files", async () => {
    const index: BackupFileEntry[] = [];
    let bytes = 0;
    for (let cursor: string | null = ""; cursor !== null;) {
      const page: { files: { key: string; size: number; contentType: string | null }[]; next: string | null } =
        await getJson(`/api/system/backup/files${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`);
      for (const file of page.files) {
        const response = await request(`/api/system/backup/file?key=${encodeURIComponent(file.key)}`);
        const content = new Uint8Array(await response.arrayBuffer());
        const path = `files/${String(index.length + 1).padStart(6, "0")}`;
        writeFileSync(join(out, path), content);
        index.push({ ...file, size: content.length, sha256: sha256(content), path });
        bytes += content.length;
      }
      cursor = page.next;
    }
    if (index.length !== live.files.count) throw new Error(`read ${index.length} files, expected ${live.files.count}`);
    const text = toJsonLines(index);
    writeFileSync(join(out, "files/index.jsonl"), text);
    return { count: index.length, bytes, index: "files/index.jsonl", sha256: sha256(text) };
  });
  const manifest: BackupManifest = { ...live, tables, files } as BackupManifest;
  // Written last: a folder without it is an export that did not finish.
  writeFileSync(join(out, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  result.manifest = {
    createdAt: manifest.createdAt,
    source: manifest.source,
    tables: tables.length,
    files: files.count,
  };
}

async function verify(folder: string) {
  return stage("verify", async () => {
    const checked = verifyBackup(folder);
    if (checked.problems.length) throw new Error(`the backup is not intact: ${checked.problems.join("; ")}`);
    return checked.manifest as BackupManifest;
  });
}

async function restoreBackup() {
  const folder = arg("in");
  if (!folder) throw new Error("--in is required");
  const restoreId = arg("restore-id") ?? `restore_${randomUUID().replaceAll("-", "")}`;
  result.restoreId = restoreId;
  const manifest = await verify(folder);
  // The server keeps only what it checks: counts and columns per table, and the number of files.
  const serverManifest = {
    ...manifest,
    tables: manifest.tables.map(({ name, count, columns }) => ({ name, count, columns })),
  };
  const begun = await stage("begin", () =>
    postJson<{ resumed: boolean }>("/api/system/restore/begin", { restoreId, manifest: serverManifest }),
  );
  result.resumed = begun.resumed;
  const rowsOf = (table: { file: string }) =>
    fromJsonLines<Record<string, unknown>>(readFileSync(join(folder, table.file), "utf8"));
  await stage("tables", async () => {
    for (const table of manifest.tables) {
      for (const rows of chunkRows(rowsOf(table))) {
        await postJson(`/api/system/restore/tables/${table.name}`, { restoreId, rows });
      }
    }
  });
  await stage("links", async () => {
    for (const table of manifest.tables) {
      for (const rows of chunkRows(rowsOf(table)))
        await postJson(`/api/system/restore/links/${table.name}`, { restoreId, rows });
    }
  });
  await stage("files", async () => {
    const files = fromJsonLines<BackupFileEntry>(readFileSync(join(folder, manifest.files.index), "utf8"));
    for (const file of files) {
      await request(`/api/system/restore/file?restoreId=${restoreId}&key=${encodeURIComponent(file.key)}`, {
        method: "PUT",
        headers: file.contentType ? { "content-type": file.contentType } : {},
        body: readFileSync(join(folder, file.path)),
      });
    }
  });
  result.restore = await stage("finish", () => postJson("/api/system/restore/finish", { restoreId }));
}

async function main() {
  if (command === "export") return exportBackup();
  if (command === "verify") {
    const folder = arg("in");
    if (!folder) throw new Error("--in is required");
    const manifest = await verify(folder);
    result.manifest = { createdAt: manifest.createdAt, source: manifest.source, tables: manifest.tables.length };
    return;
  }
  if (command === "restore") return restoreBackup();
  throw new Error("usage: backup.ts export|verify|restore (see the top of this file)");
}

main()
  .then(() => {
    result.status = "done";
  })
  .catch((error: unknown) => {
    log((error instanceof Error ? error.message : String(error)).split(secret || "\0").join("[redacted]"));
  })
  .finally(() => {
    const text = `${JSON.stringify(result, null, 2)}\n`;
    const path = arg("result");
    if (path) writeFileSync(path, text);
    else process.stdout.write(text);
    process.exit(result.status === "done" ? 0 : 1);
  });
