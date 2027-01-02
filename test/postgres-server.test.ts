/**
 * The production PostgreSQL path, which PGlite cannot take: Hyperdrive's connection string, a node-postgres pool
 * opened by `withDatabase` for one request and closed after it, and the type parsers. Runs only on a real server
 * (TEST_POSTGRES_URL, CI's `postgres` job); the dialect-parametrised files run there too, with transactions that
 * really overlap (docs/development.md).
 */
import { describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { database, withDatabase } from "../packages/cloudflare/src/infrastructure/database/database";
import { createTestPostgres, postgresServer } from "./support/postgres";

describe.skipIf(!postgresServer)("PostgreSQL through Hyperdrive's path, on a real server", () => {
  it("opens the database for one request, reads counts as numbers, and closes its connections after", async () => {
    const { pg, connectionString } = await createTestPostgres();
    const env = {
      DATABASE_DRIVER: "postgres",
      HYPERDRIVE: { connectionString } as Hyperdrive,
      ACCESS_TRUST_HEADERS: "true",
    } as Env;
    // Outside withDatabase there is no connection to use.
    expect(() => database(env)).toThrow(/postgres_not_opened/);

    const response = await worker.fetch(
      new Request("http://pf.test/api/me", { headers: { "CF-Access-Authenticated-User-Email": "dev@example.com" } }),
      env,
    );
    expect(response.status).toBe(200);

    const counted = await withDatabase(env, async (scoped) => {
      expect(scoped.SQL?.dialect).toBe("postgres");
      return (
        await database(scoped)
          .db.selectFrom("users")
          .select((eb) => eb.fn.countAll<number>().as("count"))
          .executeTakeFirstOrThrow()
      ).count;
    });
    // COUNT(*) is a bigint, which node-postgres gives as text unless told otherwise. (The one who signed in and the
    // sample project's two.)
    expect(counted).toBe(3);

    // Every connection the requests opened is gone (the test's own is the one asking).
    const others = async () =>
      (
        await pg.query<{ count: number }>(
          "SELECT COUNT(*) AS count FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()",
        )
      ).rows[0]?.count;
    await expect.poll(others, { timeout: 2000 }).toBe(0);
  });
});
