/**
 * The end-to-end tests on PostgreSQL instead of local D1: E2E_DATABASE=postgres, on the server at E2E_POSTGRES_URL
 * (default: the `postgres` image's, as in CI). Each e2e server gets a database of its own there, named after its
 * port as its state directory is (pf_e2e_<port>); the URL's own database is only used to drop and create it.
 */
import pg from "pg";

export const e2ePostgres = process.env.E2E_DATABASE === "postgres";

const serverUrl = process.env.E2E_POSTGRES_URL || "postgres://postgres:postgres@localhost:5432/postgres";
const databaseName = (port: string) => `pf_e2e_${port.replace(/\D/g, "")}`;

/** The database of the e2e server on this port. */
export function e2ePostgresUrl(port: string) {
  const url = new URL(serverUrl);
  url.pathname = `/${databaseName(port)}`;
  return url.toString();
}

/** Runs statements on a database, one after the other. */
export async function postgresSql(connectionString: string, ...statements: string[]) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    for (const statement of statements) await client.query(statement);
  } finally {
    await client.end();
  }
}

/** An empty database for the e2e server on this port, in place of the one an earlier run left. */
export async function recreateE2ePostgres(port: string) {
  const name = databaseName(port);
  await postgresSql(
    serverUrl,
    `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`,
    // The server's default collation, as a production database gets it (test/support/postgres-template.ts).
    `CREATE DATABASE "${name}" TEMPLATE template0 ENCODING 'UTF8'`,
  );
  return e2ePostgresUrl(port);
}
