import { describe, expect, it } from "vitest";
import { database } from "../packages/cloudflare/src/infrastructure/database/database";
import { createTestDatabase, testDialects } from "./support/databases";

// The test databases behave as production's where tests rely on it (docs/development.md): D1 refuses a statement
// with more than 100 parameters, and on PostgreSQL two batches at once stay apart, so a failing one rolls back only
// its own writes.

describe("the test D1", () => {
  it("binds 100 parameters to a statement, and refuses 101 as D1 does", async () => {
    const db = await createTestDatabase("d1");
    const { db: kysely } = database(db.env);
    const ids = (n: number) => Array.from({ length: n }, (_, index) => `usr_${index}`);
    await expect(kysely.selectFrom("users").select("id").where("id", "in", ids(100)).execute()).resolves.toEqual([]);
    await expect(kysely.selectFrom("users").select("id").where("id", "in", ids(101)).execute()).rejects.toThrow(
      "D1_ERROR: too many SQL variables (101 > 100)",
    );
    // In a batch too.
    const query = kysely.selectFrom("users").select("id").where("id", "in", ids(101));
    await expect(database(db.env).batch([query])).rejects.toThrow("too many SQL variables");
  });
});

describe.each(testDialects)("batches at once on %s", (dialect) => {
  it("keep a batch's writes when another batch fails at the same time", async () => {
    const db = await createTestDatabase(dialect);
    const { db: kysely, batch } = database(db.env);
    const user = (id: string) => kysely.insertInto("users").values({ id, email: `${id}@example.com`, name: id });
    await db.exec("INSERT INTO users (id, email, name) VALUES ('usr_taken', 'taken@example.com', 'Taken')");

    // Both start before either ends; the second fails on its last write (a taken id).
    const [kept, failed] = await Promise.allSettled([
      batch([user("usr_a1"), user("usr_a2")]),
      batch([user("usr_b1"), user("usr_taken")]),
    ]);
    expect(kept.status).toBe("fulfilled");
    expect(failed.status).toBe("rejected");
    const ids = await db.all<{ id: string }>("SELECT id FROM users WHERE id LIKE 'usr_a%' OR id LIKE 'usr_b%'");
    expect(ids.map((row) => row.id).sort()).toEqual(["usr_a1", "usr_a2"]);

    // And the other way round: the failing one first.
    const later = await Promise.allSettled([
      batch([user("usr_c1"), user("usr_taken")]),
      batch([user("usr_d1"), user("usr_d2")]),
    ]);
    expect(later.map((result) => result.status)).toEqual(["rejected", "fulfilled"]);
    const more = await db.all<{ id: string }>("SELECT id FROM users WHERE id LIKE 'usr_c%' OR id LIKE 'usr_d%'");
    expect(more.map((row) => row.id).sort()).toEqual(["usr_d1", "usr_d2"]);
  });
});
