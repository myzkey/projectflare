/**
 * Loads the demo data into D1, or into PostgreSQL.
 *   pnpm db:seed:local            the local database used by `pnpm dev`
 *   pnpm db:seed -- --remote      the deployed database (asks wrangler, not undoable)
 *   node scripts/seed/run.ts --persist-to=<dir>   a local database kept in another directory (the end-to-end tests)
 *   PROJECTFLARE_POSTGRES_URL=postgres://... node scripts/seed/run.ts --postgres
 *                                 a PostgreSQL database with migrations-postgres/ applied (the end-to-end tests there)
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import pg from "pg";
import { buildSeedSql, seedInvitationToken } from "./build-seed-sql.ts";

const postgres = process.argv.includes("--postgres");
const remote = process.argv.includes("--remote");
const persistTo = process.argv.find((arg) => arg.startsWith("--persist-to="))?.slice("--persist-to=".length);

if (postgres) {
  const connectionString = process.env.PROJECTFLARE_POSTGRES_URL;
  if (!connectionString) {
    console.error("Set PROJECTFLARE_POSTGRES_URL to the PostgreSQL connection string.");
    process.exit(1);
  }
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    // One query with every statement: all of them, or none.
    await client.query(buildSeedSql(new Date(), "postgres"));
  } finally {
    await client.end();
  }
} else {
  const directory = persistTo ?? ".wrangler";
  const file = `${directory}/seed.sql`;
  mkdirSync(directory, { recursive: true });
  writeFileSync(file, buildSeedSql());

  const result = spawnSync(
    "pnpm",
    [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "projectflare",
      remote ? "--remote" : "--local",
      `--file=${file}`,
      ...(persistTo && !remote ? [`--persist-to=${persistTo}`] : []),
    ],
    { stdio: "inherit" },
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
}

console.log(`
Seeded ${postgres ? "the PostgreSQL" : remote ? "the remote" : "the local"} database.
- You are local@example.com, the organization owner. Others: sato (admin), suzuki, takahashi, tanaka, ito (@example.com).
  Try them with the CF-Access-Authenticated-User-Email header (see docs/development.md).
- Pending invitation for newcomer@example.com: /invite/${seedInvitationToken}
`);
