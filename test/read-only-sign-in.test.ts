import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { forgetInstanceSettings } from "../packages/cloudflare/src/infrastructure/database/repositories/instance-settings-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const secret = "restore-secret-value";

describe.each(testDialects)("signing in while nothing may be written on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;

  const call = (method: string, path: string, body?: unknown, email = "owner@example.com") =>
    worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: {
          "CF-Access-Authenticated-User-Email": email,
          "content-type": "application/json",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    );
  const count = async (sql: string) => Number((await db.get<{ n: number | string }>(sql))?.n);
  const setState = async (state: "active" | "read_only") => {
    await db.exec(
      `INSERT INTO instance_settings (id, limits_json, state) VALUES ('instance', '{}', '${state}') ON CONFLICT (id) DO UPDATE SET state = excluded.state`,
    );
    forgetInstanceSettings(env);
  };
  /** Every row sign-in or an audit record could write. */
  const snapshot = async () => ({
    users: await db.all("SELECT id, email, access_group, updated_at FROM users ORDER BY id"),
    members: await db.all("SELECT workspace_id, user_id, role FROM workspace_members ORDER BY user_id"),
    invitations: await db.all("SELECT id, accepted_at FROM workspace_invitations ORDER BY id"),
    audits: await count("SELECT COUNT(*) AS n FROM audit_logs"),
  });

  beforeEach(async () => {
    db = await createTestDatabase(dialect, { PROVISIONING_SECRET: secret });
    env = db.env;
  });

  it("lets existing users read, refuses new ones and records nothing while read-only", async () => {
    expect((await call("GET", "/api/me")).status).toBe(200);
    const invited = await call("POST", "/api/workspaces/ws_demo/invitations", {
      email: "invitee@example.com",
      role: "member",
    });
    expect(invited.status).toBe(201);
    await setState("read_only");
    const before = await snapshot();

    const me = await call("GET", "/api/me");
    expect(me.status).toBe(200);
    await expect(me.json()).resolves.toMatchObject({
      email: "owner@example.com",
    });
    expect((await call("GET", "/api/workspaces/ws_demo/members")).status).toBe(200);
    // The invitation waits: the invitee has no user yet, and one cannot be written.
    const invitee = await call("GET", "/api/me", undefined, "invitee@example.com");
    expect(invitee.status).toBe(503);
    await expect(invitee.json()).resolves.toMatchObject({
      error: "instance_read_only",
    });
    // An audited change, refused: not recorded either (Q1).
    const refused = await call("POST", "/api/workspaces/ws_demo/invitations", {
      email: "later@example.com",
      role: "member",
    });
    expect(refused.status).toBe(503);
    expect(await snapshot()).toEqual(before);

    await setState("active");
    expect((await call("GET", "/api/me", undefined, "invitee@example.com")).status).toBe(200);
    expect(await count("SELECT COUNT(*) AS n FROM workspace_members")).toBe(2);
    expect(await count("SELECT COUNT(*) AS n FROM workspace_invitations WHERE accepted_at IS NOT NULL")).toBe(1);
  });

  it("makes no first owner of a read-only instance", async () => {
    await setState("read_only");
    const before = await snapshot();
    const first = await call("GET", "/api/me");
    expect(first.status).toBe(503);
    expect(await snapshot()).toEqual(before);
    expect(before.members).toEqual([]);
  });

  it("signs nobody in while a restore runs, so nobody takes the restored organization", async () => {
    const restore = (path: string, body: unknown) =>
      worker.fetch(
        new Request(`http://pf.test/api/system/restore/${path}`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${secret}`,
            "content-type": "application/json",
          },
          body: JSON.stringify(body),
        }),
        env,
      );
    const manifest = await (async () => {
      // A source instance with one owner, exported while read-only.
      const source = await createTestDatabase(dialect, {
        PROVISIONING_SECRET: secret,
      });
      const signIn = await worker.fetch(
        new Request("http://pf.test/api/me", {
          headers: { "CF-Access-Authenticated-User-Email": "a@example.com" },
        }),
        source.env,
      );
      expect(signIn.status).toBe(200);
      await source.exec(
        "INSERT INTO instance_settings (id, limits_json, state) VALUES ('instance', '{}', 'read_only') ON CONFLICT (id) DO UPDATE SET state = 'read_only'",
      );
      forgetInstanceSettings(source.env);
      const get = async (path: string) =>
        (await (
          await worker.fetch(
            new Request(`http://pf.test/api/system/backup/${path}`, {
              headers: { authorization: `Bearer ${secret}` },
            }),
            source.env,
          )
        ).json()) as any;
      const value = await get("manifest");
      const tables: Record<string, unknown[]> = {};
      for (const table of value.tables) tables[table.name] = (await get(`tables/${table.name}?offset=0`)).rows;
      return { value, tables };
    })();

    const restoreId = "restore_signin_1";
    expect((await restore("begin", { restoreId, manifest: manifest.value })).status).toBe(200);
    /** Sends the rows of these tables; the statuses of the pages that were not accepted. */
    const sendTables = async (names: string[]) => {
      const refused: number[] = [];
      for (const name of names) {
        const rows = manifest.tables[name] ?? [];
        const status = rows.length ? (await restore(`tables/${name}`, { restoreId, rows })).status : 200;
        if (status !== 200) refused.push(status);
      }
      return refused;
    };
    await expect(sendTables(["users", "workspaces"])).resolves.toEqual([]);
    // The restored organization exists and has no member yet: the moment a first owner would be made.
    for (const email of ["intruder@example.com", "a@example.com"]) {
      const response = await call("GET", "/api/me", undefined, email);
      expect(response.status).toBe(503);
      await expect(response.json()).resolves.toMatchObject({
        error: "restore_in_progress",
      });
    }
    expect(await count("SELECT COUNT(*) AS n FROM workspace_members")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM users WHERE email = 'intruder@example.com'")).toBe(0);

    const rest = (manifest.value.tables as { name: string }[])
      .map((table) => table.name)
      .filter((name) => !["users", "workspaces"].includes(name));
    await expect(sendTables(rest)).resolves.toEqual([]);
    const finished = await restore("finish", { restoreId });
    expect(finished.status).toBe(200);
    const after = await call("GET", "/api/me", undefined, "a@example.com");
    expect(after.status).toBe(200);
    const owners = await db.all<{ email: string }>(
      "SELECT u.email FROM workspace_members m JOIN users u ON u.id = m.user_id WHERE m.role = 'owner'",
    );
    expect(owners).toEqual([{ email: "a@example.com" }]);
  });
});
