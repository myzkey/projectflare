import { beforeEach, describe, expect, it } from "vitest";
import type { HttpClientOptions } from "../packages/cli/src/adapters/http-client.ts";
import type { Command } from "../packages/cli/src/presentation/command.ts";
import { serverClient } from "../packages/cli/src/presentation/server.ts";
import { displayWidth, formatTable } from "../packages/cli/src/presentation/table.ts";
import { origin, viewer, useWorkerCli } from "./support/cli-worker";
import { type TestDatabase, testDialects } from "./support/databases";

// login's check, status --check and project list, and what the server refuses (docs/cli.md#commands). The server
// decides what a token may do; the CLI only reports it with the right exit code, and never prints the token.

/** A command that writes, as later commands (#224) will: what a read-only token or a viewer cannot do. */
const createTask: Command = {
  name: "test create-task",
  summary: "Creates a task (test only)",
  async run(context) {
    const { body } = await serverClient(context).request({
      method: "POST",
      path: "/projects/prj_a/tasks",
      body: { title: "From a test" },
      signal: context.signal,
    });
    return { data: body, text: "created" };
  },
};

describe.each(testDialects)("cli commands against the Worker on %s", (dialect) => {
  const t = useWorkerCli(dialect, [createTask]);
  const { cli, json, login, createToken, revoke, workerFetch } = t;
  let db: TestDatabase;
  let keychain: Map<string, string>;
  let secrets: string[];
  beforeEach(() => {
    ({ db, keychain, secrets } = t);
  });

  it("login checks the token with the server and shows who it is, never the token", async () => {
    const { token, id } = await createToken({ accessLevel: "read", projectIds: ["prj_a"] });
    const text = await login(token);
    expect(text.code).toBe(0);
    expect(text.stderr).toBe("");
    expect(text.stdout).toContain("Signed in as owner <owner@example.com>.");
    expect(text.stdout).toContain("Organization: Demo Org (ws_demo), role owner");
    expect(text.stdout).toContain("Token: read only; projects prj_a");
    expect(keychain.get(`default@${origin}`)).toBe(token);

    const again = await json(["login", "--url", origin, "--token-stdin"], { stdin: token });
    expect(again.envelope).toMatchObject({
      ok: true,
      data: {
        profile: "default",
        origin,
        verification: "verified",
        warning: null,
        identity: {
          user: { email: "owner@example.com" },
          organization: { id: "ws_demo", name: "Demo Org", role: "owner" },
          token: { id, accessLevel: "read", projectIds: ["prj_a"] },
        },
      },
    });
  });

  it("login stores nothing when the server refuses the token, and keeps the profile's token", async () => {
    const good = await createToken({ accessLevel: "write" });
    expect((await login(good.token)).code).toBe(0);

    const revoked = await createToken({ accessLevel: "read" });
    await revoke(revoked.id);
    const expired = await createToken({ accessLevel: "read" });
    await db.exec(`UPDATE api_tokens SET expires_at = '2000-01-01T00:00:00.000Z' WHERE id = '${expired.id}'`);
    for (const refused of [revoked.token, expired.token, "pft_unknown_token_value"]) {
      const result = await login(refused);
      expect(result.code).toBe(4);
      expect(result.stdout).toBe("");
      expect(result.stderr).toContain("The server refused the API token");
      expect(result.stderr).toContain("Nothing was saved.");
      expect(keychain.get(`default@${origin}`)).toBe(good.token);
    }
    const envelope = (await json(["login", "--url", origin, "--token-stdin"], { stdin: revoked.token })).envelope;
    expect(envelope).toMatchObject({
      ok: false,
      error: { code: "unauthenticated", details: { status: 401, serverError: "invalid_token" } },
    });

    // A first login with a refused token leaves no profile behind.
    const fresh = await cli(["login", "--profile", "other", "--url", origin, "--token-stdin"], {
      stdin: revoked.token,
    });
    expect(fresh.code).toBe(4);
    expect((await json(["profile", "list"])).envelope.data.profiles.map((p: { name: string }) => p.name)).toEqual([
      "default",
    ]);
  });

  it("login stores the token with a warning when the server cannot be reached, and skips the check on request", async () => {
    const { token } = await createToken({ accessLevel: "read" });
    const offline: HttpClientOptions["fetch"] = () =>
      Promise.reject(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } }));
    const text = await cli(["login", "--url", origin, "--token-stdin"], { stdin: token, fetch: offline });
    expect(text.code).toBe(0);
    expect(text.stderr).toContain("projectflare: warning: The token was saved but not checked: Could not reach");
    expect(keychain.get(`default@${origin}`)).toBe(token);

    const quiet = await json(["login", "--url", origin, "--token-stdin"], { stdin: token, fetch: offline });
    expect(quiet.envelope).toMatchObject({ ok: true, data: { verification: "unverified", identity: null } });
    expect(quiet.envelope.data.warning).toContain("ECONNREFUSED");

    let called = false;
    const watched: HttpClientOptions["fetch"] = (input, init) => ((called = true), workerFetch(input, init));
    const skipped = await cli(["login", "--url", origin, "--token-stdin", "--no-verify"], {
      stdin: "pft_unknown_token_value",
      fetch: watched,
    });
    secrets.push("pft_unknown_token_value");
    expect(skipped).toMatchObject({ code: 0, stderr: "" });
    expect(skipped.stdout).toContain("not checked with the server (--no-verify)");
    expect(called).toBe(false);
  });

  it("status stays offline; status --check asks the server and fails as the request does", async () => {
    const { token, id } = await createToken({ accessLevel: "write" });
    expect((await login(token)).code).toBe(0);

    let requests = 0;
    const counted: HttpClientOptions["fetch"] = (input, init) => (requests++, workerFetch(input, init));
    const offline = await json(["status"], { fetch: counted });
    expect(offline.envelope).toMatchObject({ ok: true, data: { server: null, credential: { present: true } } });
    expect(requests).toBe(0);

    const checked = await cli(["status", "--check"]);
    expect(checked.code).toBe(0);
    expect(checked.stdout).toContain("Server:     reachable");
    expect(checked.stdout).toContain("Token: read and write; all projects the user can open");
    expect((await json(["status", "--check"])).envelope).toMatchObject({
      ok: true,
      data: { server: { reachable: true, identity: { token: { id, accessLevel: "write", projectIds: null } } } },
    });

    await revoke(id);
    const refused = await json(["status", "--check"]);
    expect(refused).toMatchObject({ code: 4, envelope: { ok: false, error: { code: "unauthenticated" } } });
    // Plain status still works: it does not ask the server.
    expect((await json(["status"])).code).toBe(0);

    const unreachable = await json(["status", "--check"], {
      fetch: () => Promise.reject(new TypeError("fetch failed")),
    });
    expect(unreachable).toMatchObject({ code: 5, envelope: { error: { code: "network_error" } } });

    expect(await json(["status", "--check", "--profile", "nope"])).toMatchObject({
      code: 3,
      envelope: { error: { code: "profile_not_found" } },
    });
  });

  it("project list prints a table and the JSON list, limited to the token's projects", async () => {
    const all = await createToken({ accessLevel: "read" });
    expect((await login(all.token)).code).toBe(0);
    const table = await cli(["project", "list"]);
    expect(table.code).toBe(0);
    // The D1 test database also holds the demo project; only these two are this test's.
    const rows = table.stdout.split("\n").map((line) => line.split(/\s{2,}/));
    expect(rows[0]).toEqual(["ID", "KEY", "NAME", "ORGANIZATION"]);
    expect(rows).toContainEqual(["prj_a", "ALP", "Alpha", "Demo Org"]);
    expect(rows).toContainEqual(["prj_b", "BET", "Beta", "Demo Org"]);
    expect(table.stdout.endsWith("\n")).toBe(true);
    const list = await json(["project", "list"]);
    expect(list.code).toBe(0);
    expect(Array.isArray(list.envelope.data)).toBe(true);
    expect(list.envelope.data.map((project: { id: string }) => project.id)).toEqual(
      expect.arrayContaining(["prj_a", "prj_b"]),
    );
    expect(list.envelope.data[0]).toMatchObject({ id: "prj_a", key: "ALP", name: "Alpha", workspaceId: "ws_demo" });

    // A token limited to one project lists only it, whatever the user can open: the server decides.
    const scoped = await createToken({ accessLevel: "read", projectIds: ["prj_b"] });
    const env = { PROJECTFLARE_URL: origin, PROJECTFLARE_TOKEN: scoped.token };
    expect((await json(["project", "list"], { env })).envelope.data.map((p: { id: string }) => p.id)).toEqual([
      "prj_b",
    ]);

    await revoke(all.id);
    expect(await json(["project", "list"])).toMatchObject({
      code: 4,
      envelope: { error: { code: "unauthenticated" } },
    });
    expect(await json(["project", "list"], { env: {} })).toMatchObject({ code: 4 });
  });
  it("reports what the server refuses with exit 4: a read-only token, and a role that does not allow it", async () => {
    const reader = await createToken({ accessLevel: "read" });
    const readOnly = await cli(["test", "create-task"], {
      env: { PROJECTFLARE_URL: origin, PROJECTFLARE_TOKEN: reader.token },
    });
    expect(readOnly.code).toBe(4);
    expect(readOnly.stderr).toContain("The API token is read only; this needs a token with write access");
    expect(readOnly.stderr).toContain("token_read_only, HTTP 403");

    // A viewer's write token still cannot write: never more than the user's own role.
    const viewers = await createToken({ accessLevel: "write" }, viewer);
    const forbidden = await json(["test", "create-task"], {
      env: { PROJECTFLARE_URL: origin, PROJECTFLARE_TOKEN: viewers.token },
    });
    expect(forbidden).toMatchObject({
      code: 4,
      envelope: { error: { code: "permission_denied", details: { status: 403, serverError: "forbidden" } } },
    });
    expect(await db.get("SELECT COUNT(*) AS n FROM tasks WHERE title = 'From a test'")).toEqual({ n: 0 });
  });
});

describe("cli text output of server data", () => {
  it("replaces control characters, so a name cannot rewrite the terminal", () => {
    const table = formatTable(["ID", "NAME"], [["prj_a", "Evil\u001b[2J\nline\u202e"]]);
    expect(table).toBe("ID     NAME\nprj_a  Evil�[2J�line�");
  });

  it("pads a column by the width a terminal gives it, two columns for a wide character", () => {
    expect(displayWidth("Todo作業中")).toBe(10);
    expect(
      formatTable(
        ["STATUS", "KEY"],
        [
          ["作業中", "A-1"],
          ["Todo", "A-2"],
        ],
      ),
    ).toBe("STATUS  KEY\n作業中  A-1\nTodo    A-2");
  });
});
