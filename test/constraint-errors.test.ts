import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { constraintError } from "../packages/cloudflare/src/infrastructure/database/constraint-errors";
import { ApplicationError } from "../packages/core/src/domain/errors";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const pgError = (code: string, constraint?: string) =>
  Object.assign(new Error(`violates constraint "${constraint}" (Key (email)=(ann@example.com))`), { code, constraint });
const answer = (error: unknown) => {
  const mapped = constraintError(error);
  return mapped && { code: mapped.code, status: mapped.status, details: mapped.details };
};

describe("database refusals", () => {
  it("maps SQLite (D1) constraint messages to 409 or 400, without the database's text", () => {
    expect(answer(new Error("D1_ERROR: UNIQUE constraint failed: users.email: SQLITE_CONSTRAINT"))).toEqual({
      code: "conflict",
      status: 409,
      details: undefined,
    });
    expect(answer(new Error("D1_ERROR: FOREIGN KEY constraint failed: SQLITE_CONSTRAINT"))).toMatchObject({
      code: "invalid_value",
      status: 400,
    });
    // An unnamed CHECK reports its expression: not shown.
    expect(answer(new Error("CHECK constraint failed: progress BETWEEN 0 AND 100"))).toEqual({
      code: "invalid_value",
      status: 400,
      details: undefined,
    });
    expect(answer(new Error("NOT NULL constraint failed: tasks.title"))?.details).toBeUndefined();
    expect(answer(new Error("D1_ERROR: string or blob too big: SQLITE_TOOBIG"))).toMatchObject({
      code: "value_too_long",
      status: 400,
    });
    // Wrapped (as Kysely or D1 may): found in the cause.
    expect(answer(new Error("batch failed", { cause: new Error("UNIQUE constraint failed: x.y") }))?.status).toBe(409);
  });

  it("maps PostgreSQL SQLSTATEs to 409 or 400, with a CHECK's name only", () => {
    expect(answer(pgError("23505", "users_email_lower"))).toEqual({
      code: "conflict",
      status: 409,
      details: undefined,
    });
    expect(answer(pgError("23514", "tasks_progress_check"))).toEqual({
      code: "invalid_value",
      status: 400,
      details: { constraint: "tasks_progress_check" },
    });
    expect(answer(pgError("23503", "tasks_project_id_fkey"))).toEqual({
      code: "invalid_value",
      status: 400,
      details: undefined,
    });
    expect(answer(pgError("22003"))?.code).toBe("invalid_value");
    expect(answer(pgError("22021"))?.code).toBe("invalid_value");
  });

  it("leaves every other error alone", () => {
    expect(constraintError(new Error("network down"))).toBeNull();
    expect(constraintError(Object.assign(new Error("x"), { code: "ECONNRESET" }))).toBeNull();
    expect(constraintError(Object.assign(new Error("x"), { code: "40001" }))).toBeNull();
    expect(constraintError(new ApplicationError("task_not_found", 404))).toBeNull();
    expect(constraintError("UNIQUE constraint failed")).toBeNull();
  });
});

describe.each(testDialects)("a write the database refuses, on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  async function api(path: string, body: unknown) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method: "POST",
        headers: { "CF-Access-Authenticated-User-Email": "owner@example.com", "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = { ...db.env, AUTH_MODE: "development" } as Env;
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('prj_x', 'ws_demo', 'X', 'x', 'X');
      INSERT INTO project_members (project_id, user_id, role)
        SELECT 'prj_x', id, 'admin' FROM users WHERE email = 'local@example.com';
    `);
    // A unique key the domain does not know of, so the database is the one to refuse the second task.
    await db.exec("CREATE UNIQUE INDEX test_tasks_title ON tasks (project_id, title)");
  });

  it("answers 409 conflict, not 500, and never shows the SQL", async () => {
    expect((await api("/api/projects/prj_x/tasks", { title: "Once" })).status).toBe(201);
    const again = await api("/api/projects/prj_x/tasks", { title: "Once" });
    expect(again).toEqual({ status: 409, body: { error: "conflict" } });
    expect(JSON.stringify(again.body)).not.toMatch(/UNIQUE|INSERT|tasks|duplicate/i);
    expect(Number((await db.get("SELECT COUNT(*) AS n FROM tasks WHERE project_id = 'prj_x'"))?.n)).toBe(1);
  });
});
