import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import {
  compareReleases,
  compatibility,
  lockSql,
  runsRelease,
  timeTravelBookmark,
  unlockSql,
  unsupportedBindings,
} from "../scripts/cloudflare/instance-lib";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const target = { tag: "v1.2.0", commit: "b".repeat(40), migration: "0030_instance_operation_lock.sql" };
const running = (version: string, build: string | null = "a".repeat(12)) => ({ version, build });

describe("whether a release may replace what runs", () => {
  it("orders release tags", () => {
    expect(compareReleases("v1.10.0", "v1.9.3")).toBeGreaterThan(0);
    expect(compareReleases("v1.2.0", "v1.2.0")).toBe(0);
    expect(compareReleases("v0.9.0", "v1.0.0")).toBeLessThan(0);
    expect(compareReleases("v1.2.0", "1.2.0+abc")).toBeNull();
  });

  it("installs, re-runs and upgrades", () => {
    expect(compatibility({ workerExists: false, running: null, databaseMigration: null, target })).toMatchObject({
      ok: true,
      kind: "install",
    });
    expect(
      compatibility({
        workerExists: true,
        running: running("v1.2.0", "b".repeat(12)),
        databaseMigration: target.migration,
        target,
      }),
    ).toMatchObject({ ok: true, kind: "rerun", schemaAhead: false });
    expect(
      compatibility({ workerExists: true, running: running("v1.1.0"), databaseMigration: "0028_x.sql", target }),
    ).toMatchObject({ ok: true, kind: "upgrade" });
  });

  it("refuses a moved tag, and an older release or a newer database without --rollback", () => {
    expect(
      compatibility({ workerExists: true, running: running("v1.2.0"), databaseMigration: target.migration, target }),
    ).toMatchObject({ ok: false, reason: expect.stringContaining("the tag moved") });
    const older = { workerExists: true, running: running("v1.3.0"), databaseMigration: "0031_y.sql", target };
    expect(compatibility(older)).toMatchObject({ ok: false, reason: expect.stringContaining("--rollback") });
    // A rollback runs the older code on the newer schema; nothing is undone.
    expect(compatibility(older, { rollback: true })).toMatchObject({ ok: true, kind: "rollback", schemaAhead: true });
    const unreleasedAhead = {
      workerExists: true,
      running: running("0.3.0+abc"),
      databaseMigration: "0031_y.sql",
      target,
    };
    expect(compatibility(unreleasedAhead)).toMatchObject({ ok: false });
  });

  it("lets a broken deploy be fixed forward when the database is not newer", () => {
    expect(
      compatibility({ workerExists: true, running: null, databaseMigration: "0029_instance_identity.sql", target }),
    ).toMatchObject({ ok: true, kind: "repair" });
    expect(compatibility({ workerExists: true, running: null, databaseMigration: "0031_y.sql", target })).toMatchObject(
      {
        ok: false,
      },
    );
  });

  it("refuses a release whose wrangler.toml needs a binding the script cannot provide", () => {
    expect(unsupportedBindings(readFileSync("wrangler.toml", "utf8"))).toEqual([]);
    expect(unsupportedBindings('[[kv_namespaces]]\nbinding = "KV"\n[[d1_databases]]\n[vars]\n')).toEqual([
      "kv_namespaces",
    ]);
  });

  it("succeeds only when the release itself answers", () => {
    const release = { tag: "v1.2.0", commit: "b".repeat(40) };
    expect(runsRelease({ version: "v1.2.0", build: "b".repeat(12) }, release)).toBe(true);
    expect(runsRelease({ version: "v1.1.0", build: "b".repeat(12) }, release)).toBe(false);
    expect(runsRelease({ version: "v1.2.0", build: "c".repeat(12) }, release)).toBe(false);
    expect(runsRelease(null, release)).toBe(false);
  });

  it("reads the D1 Time Travel bookmark taken before migrating", () => {
    expect(timeTravelBookmark('{"bookmark":"00000085-0000024c-00004c6d-8e61117bf38d7adb71b934ebbf891683"}')).toBe(
      "00000085-0000024c-00004c6d-8e61117bf38d7adb71b934ebbf891683",
    );
    expect(timeTravelBookmark("error")).toBeNull();
  });
});

describe("the operation lock", () => {
  const holder = (rows: Array<{ operation_id: string }>) => rows.at(-1)?.operation_id;
  const t0 = new Date("2026-12-26T00:00:00Z");
  const later = new Date("2026-12-26T00:10:00Z");
  const expired = new Date("2026-12-26T02:00:00Z");

  it("lets one operation run at a time on SQLite (D1), resumes the same one and frees after expiry", () => {
    const db = new DatabaseSync(":memory:");
    const take = (id: string, now: Date) => {
      const statements = lockSql(id, "apply", now).split("; ");
      for (const statement of statements.slice(0, -1)) db.exec(statement);
      return holder(db.prepare(statements.at(-1) as string).all() as unknown as Array<{ operation_id: string }>);
    };
    expect(take("op_first_run", t0)).toBe("op_first_run");
    expect(take("op_second_run", later)).toBe("op_first_run");
    // A retry of the same operation keeps its lock.
    expect(take("op_first_run", later)).toBe("op_first_run");
    expect(take("op_second_run", expired)).toBe("op_second_run");
    db.exec(unlockSql("op_first_run"));
    expect(take("op_third_run", expired)).toBe("op_second_run");
    db.exec(unlockSql("op_second_run"));
    expect(take("op_third_run", expired)).toBe("op_third_run");
  });

  it("does the same on PostgreSQL", async () => {
    const db = new PGlite();
    const take = async (id: string, now: Date) => {
      const results = await db.exec(lockSql(id, "apply", now));
      return holder(results.at(-1)?.rows as Array<{ operation_id: string }>);
    };
    expect(await take("op_first_run", t0)).toBe("op_first_run");
    expect(await take("op_second_run", later)).toBe("op_first_run");
    expect(await take("op_second_run", expired)).toBe("op_second_run");
    await db.exec(unlockSql("op_second_run"));
    expect(await take("op_third_run", later)).toBe("op_third_run");
    await db.close();
  });
});
