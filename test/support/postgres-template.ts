/**
 * Vitest global setup: builds the PostgreSQL schema once for the whole run and hands it to every test file.
 *
 * A new PGlite runs initdb (about 0.6 s of WebAssembly alone, many times that under a loaded full run) before the
 * migrations. Done in each test file, it landed in whichever test first asked for a database, which then went past
 * its timeout. Here it is done once, and each file starts its databases from the dump.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  interface ProvidedContext {
    /** The file with the data directory of a PGlite with migrations-postgres/ applied. */
    pgliteTemplate: string;
  }
}

const migrationsDir = new URL("../../migrations-postgres/", import.meta.url);

/** A PGlite data directory with every migration applied. */
export async function buildPostgresTemplate(): Promise<File | Blob> {
  const pg = new PGlite();
  for (const file of readdirSync(migrationsDir)
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    await pg.exec(readFileSync(new URL(file, migrationsDir), "utf8"));
  }
  const dump = await pg.dumpDataDir("none");
  await pg.close();
  return dump;
}

export default async function setup(project: TestProject) {
  const folder = mkdtempSync(join(tmpdir(), "pf-pglite-"));
  const file = join(folder, "template.tar");
  writeFileSync(file, new Uint8Array(await (await buildPostgresTemplate()).arrayBuffer()));
  project.provide("pgliteTemplate", file);
  return () => rmSync(folder, { recursive: true, force: true });
}
