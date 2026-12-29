/**
 * Vitest global setup: builds the PostgreSQL schema once for the whole run and hands it to every test file.
 *
 * A new PGlite runs initdb (about 0.6 s of WebAssembly alone, many times that under a loaded full run) before the
 * migrations. Done in each test file, it landed in whichever test first asked for a database, which then went past
 * its timeout. Here it is done once, and each file starts its databases from the dump.
 *
 * With TEST_POSTGRES_URL set, the schema goes instead into a template database on that server, applied by the
 * production migrator (scripts/db/migrate-postgres.ts); each test database is a copy of it (postgres.ts).
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import type { TestProject } from "vitest/node";
import { migratePostgres } from "../../scripts/db/migrate-postgres";

declare module "vitest" {
  interface ProvidedContext {
    /** The file with the data directory of a PGlite with migrations-postgres/ applied. */
    pgliteTemplate: string;
    /** The migrated template database on the TEST_POSTGRES_URL server, which test databases are copied from. */
    postgresTemplate: string;
  }
}

/** A real PostgreSQL server to run the PostgreSQL tests on instead of PGlite (postgres://user:password@host/db). */
export const postgresServerUrl = process.env.TEST_POSTGRES_URL || undefined;

/** The same server's URL, at another database. */
export function withDatabaseName(url: string, name: string) {
  const parsed = new URL(url);
  parsed.pathname = `/${name}`;
  return parsed.toString();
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

async function setupServer(project: TestProject, url: string) {
  const name = `pf_test_${process.pid}_${Date.now().toString(36)}`;
  const run = async (statement: string) => {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      return await client.query(statement);
    } finally {
      await client.end();
    }
  };
  // Text sorts by code unit, as on D1 (SQLite's BINARY) and PGlite, and as core compares ids, whatever locale the
  // server was initialised with (the postgres image's is en_US.utf8, which orders "a_b" before "a1").
  await run(`CREATE DATABASE "${name}" TEMPLATE template0 ENCODING 'UTF8' LOCALE_PROVIDER libc LOCALE 'C'`);
  await migratePostgres(withDatabaseName(url, name), () => {});
  project.provide("postgresTemplate", name);
  return async () => {
    // The template, and any test database a test that timed out left behind.
    const { rows } = await run(`SELECT datname FROM pg_database WHERE datname LIKE '${name}%'`);
    for (const { datname } of rows) await run(`DROP DATABASE IF EXISTS "${datname}" WITH (FORCE)`);
  };
}

export default async function setup(project: TestProject) {
  if (postgresServerUrl) return setupServer(project, postgresServerUrl);
  const folder = mkdtempSync(join(tmpdir(), "pf-pglite-"));
  const file = join(folder, "template.tar");
  writeFileSync(file, new Uint8Array(await (await buildPostgresTemplate()).arrayBuffer()));
  project.provide("pgliteTemplate", file);
  return () => rmSync(folder, { recursive: true, force: true });
}
