import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

/**
 * Every authenticated request signs in (user-repository.ts recordSignIn): a known user's row is written only when
 * their Access group changed, so ordinary requests write nothing to users.
 */
describe.each(testDialects)("sign-in writes on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  const email = "ann@example.com";
  const sentinel = "2000-01-01 00:00:00";

  const me = async (headers: { group?: string; name?: string } = {}) => {
    const response = await worker.fetch(
      new Request("http://pf.test/api/me", {
        headers: {
          "CF-Access-Authenticated-User-Email": email,
          ...(headers.name ? { "CF-Access-Authenticated-User-Name": headers.name } : {}),
          ...(headers.group ? { "Cf-Access-Groups": headers.group } : {}),
        },
      }),
      env,
    );
    expect(response.status).toBe(200);
    return (await response.json()) as { id: string; name: string };
  };
  const row = () =>
    db.get<{ id: string; name: string; access_group: string | null; updated_at: string }>(
      "SELECT id, name, access_group, updated_at FROM users WHERE email = ?",
      email,
    );
  // Marks the row, so that any later UPDATE shows as a changed updated_at.
  const mark = () => db.exec(`UPDATE users SET updated_at = '${sentinel}' WHERE email = '${email}'`);

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
  });

  it("creates the user on the first sign-in with their name and group", async () => {
    const user = await me({ name: "Ann Lee", group: "engineering" });
    expect(await row()).toMatchObject({ id: user.id, name: "Ann Lee", access_group: "engineering" });
  });

  it("writes nothing on later requests with the same identity", async () => {
    await me({ name: "Ann Lee", group: "engineering" });
    await mark();
    await me({ name: "Ann Lee", group: "engineering" });
    await me({ name: "Ann Lee", group: "engineering" });
    expect(await row()).toMatchObject({ access_group: "engineering", updated_at: sentinel });
  });

  it("writes nothing for a user without a group", async () => {
    await me();
    await mark();
    await me();
    expect(await row()).toMatchObject({ access_group: null, updated_at: sentinel });
  });

  it("writes a changed group at once, and a group that went away", async () => {
    await me({ group: "engineering" });
    await mark();
    await me({ group: "design" });
    const changed = await row();
    expect(changed?.access_group).toBe("design");
    expect(changed?.updated_at).not.toBe(sentinel);
    await mark();
    await me();
    expect(await row()).toMatchObject({ access_group: null });
    expect((await row())?.updated_at).not.toBe(sentinel);
  });

  it("keeps a known user's own name whatever name Access sends, without writing", async () => {
    await me({ name: "Ann Lee", group: "engineering" });
    await db.exec(`UPDATE users SET name = 'Annie' WHERE email = '${email}'`);
    await mark();
    const user = await me({ name: "Ann Lee", group: "engineering" });
    expect(user.name).toBe("Annie");
    expect(await row()).toMatchObject({ name: "Annie", updated_at: sentinel });
  });
});
