import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

/** A Cloudflare Access sign-in is one user per email whatever its case, as an OIDC sign-in or an invitation. */
describe.each(testDialects)("email case on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  const me = async (email: string) => {
    const response = await worker.fetch(
      new Request("http://pf.test/api/me", { headers: { "CF-Access-Authenticated-User-Email": email } }),
      env,
    );
    return { status: response.status, body: (await response.json()) as any };
  };

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
  });

  it("stores the email in lowercase and finds the same user whatever case Access sends", async () => {
    const first = await me("  Ann.Lee@Example.COM ");
    expect(first.status).toBe(200);
    const again = await me("ann.lee@example.com");
    expect(again.status).toBe(200);
    expect(first.body).toMatchObject({ id: expect.any(String), email: "ann.lee@example.com" });
    expect(again.body.id).toBe(first.body.id);
    expect(await db.all("SELECT email FROM users WHERE lower(email) = 'ann.lee@example.com'")).toEqual([
      { email: "ann.lee@example.com" },
    ]);
  });
});
