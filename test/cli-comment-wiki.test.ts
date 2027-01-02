import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { origin, owner, useWorkerCli } from "./support/cli-worker";
import { type TestDatabase, testDialects } from "./support/databases";

// comment add and list, wiki search and view against the Worker (docs/cli.md#commands).

describe.each(testDialects)("cli commands against the Worker on %s", (dialect) => {
  const t = useWorkerCli(dialect);
  const { cli, json, login, createToken } = t;
  let env: Env;
  let db: TestDatabase;
  beforeEach(() => {
    ({ env, db } = t);
  });

  it("comment add posts the arguments or stdin, and comment list shows the latest oldest first", async () => {
    const { token } = await createToken({ accessLevel: "write" });
    expect((await login(token)).code).toBe(0);
    expect(await cli(["comment", "list", "ALP-1"])).toMatchObject({ code: 0, stdout: "No comments on ALP-1.\n" });

    expect(await cli(["comment", "add", "ALP-1", "Looks", "good"])).toMatchObject({
      code: 0,
      stdout: "Commented on ALP-1.\n",
    });
    const piped = await json(["comment", "add", "ALP-1"], { stdin: "From stdin\n\tsecond line" });
    expect(piped.envelope).toMatchObject({ ok: true, data: { body: "From stdin\n\tsecond line" } });
    // The server refuses control characters in a comment: exit 6, nothing posted.
    expect(await json(["comment", "add", "ALP-1", "Evil\u001b[2J"])).toMatchObject({
      code: 6,
      envelope: { error: { code: "invalid_request", details: { serverError: "invalid_text" } } },
    });
    for (let index = 0; index < 3; index++) {
      expect((await cli(["comment", "add", "ALP-1", `Note ${index}`])).code).toBe(0);
    }

    // Comments written in the same second: give them distinct times, so their order is the test's.
    await db.exec(`
      UPDATE task_comments SET created_at = CASE body
        WHEN 'Looks good' THEN '2027-01-01 10:00:00' WHEN 'Note 0' THEN '2027-01-01 10:02:00'
        WHEN 'Note 1' THEN '2027-01-01 10:03:00' WHEN 'Note 2' THEN '2027-01-01 10:04:00'
        ELSE '2027-01-01 10:01:00' END
      WHERE task_id = 'tsk_a1';
      UPDATE task_comments SET updated_at = created_at WHERE task_id = 'tsk_a1';`);
    const text = await cli(["comment", "list", "ALP-1", "--limit", "4"]);
    expect(text.code).toBe(0);
    const blocks = text.stdout.trimEnd().split("\n\n");
    expect(blocks[0]).toBe("Older comments are not shown; --limit takes up to 1000.");
    expect(blocks.slice(1).map((block) => block.split("\n").slice(1))).toEqual([
      ["  From stdin", "      second line"],
      ["  Note 0"],
      ["  Note 1"],
      ["  Note 2"],
    ]);
    expect(blocks[1]).toMatch(/^owner {2}2027-01-01 10:01:00$/m);

    const all = await json(["comment", "list", "ALP-1"]);
    expect(all.envelope.data).toMatchObject({ task: { id: "tsk_a1", taskKey: "ALP-1" }, truncated: false });
    expect(all.envelope.data.comments.map((comment: { body: string }) => comment.body)).toEqual([
      "Note 2",
      "Note 1",
      "Note 0",
      "From stdin\n\tsecond line",
      "Looks good",
    ]);

    expect(await json(["comment", "add", "ALP-1"], { stdin: "  \n" })).toMatchObject({
      code: 2,
      envelope: { error: { code: "missing_argument" } },
    });
    expect(await json(["comment", "list", "ALP-1", "--limit", "0"])).toMatchObject({ code: 2 });
    expect(await json(["comment", "add", "ALP-99", "Hi"])).toMatchObject({ code: 6 });

    const reader = await createToken({ accessLevel: "read" });
    const env = { PROJECTFLARE_URL: origin, PROJECTFLARE_TOKEN: reader.token };
    expect(await json(["comment", "add", "ALP-1", "Nope"], { env })).toMatchObject({
      code: 4,
      envelope: { error: { code: "permission_denied" } },
    });
    expect((await json(["comment", "list", "ALP-1"], { env })).envelope.data.comments).toHaveLength(5);
  });

  it("wiki search finds pages a page of results at a time, and wiki view shows one, only in the token's projects", async () => {
    async function page(projectId: string, title: string, bodyMarkdown: string) {
      const response = await worker.fetch(
        new Request(`${origin}/api/projects/${projectId}/wiki`, {
          method: "POST",
          headers: { ...owner, "content-type": "application/json" },
          body: JSON.stringify({ title, bodyMarkdown }),
        }),
        env,
      );
      if (response.status !== 201) throw new Error(`page not created: ${await response.text()}`);
      return ((await response.json()) as { id: string }).id;
    }
    const setup = await page("prj_a", "Setup guide", "Install with pnpm.");
    // The app refuses control characters; one already stored is still shown safely.
    await db.exec(
      `UPDATE wiki_pages SET body_markdown = 'Install with pnpm.\n\u001b[2Jcleared\tthen run.' WHERE id = '${setup}'`,
    );
    await page("prj_a", "Release notes", "Mentions setup once.");
    await page("prj_a", "Glossary", "Words.");
    const secret = await page("prj_b", "Setup B", "Secret setup.");
    const { token } = await createToken({ accessLevel: "read", projectIds: ["prj_a"] });
    const vars = { PROJECTFLARE_URL: origin, PROJECTFLARE_TOKEN: token };

    // The server searches: title or body, any case; another project's page is not found.
    const found = await json(["wiki", "search", "SETUP", "--project", "prj_a"], { env: vars });
    expect(found.code).toBe(0);
    expect(found.envelope.data).toMatchObject({ hasMore: false, nextCursor: null });
    expect(found.envelope.data.items.map((item: { title: string }) => item.title).sort()).toEqual([
      "Release notes",
      "Setup guide",
    ]);
    expect(found.envelope.data.items[0]).toMatchObject({ excerpt: expect.any(String) });
    expect(found.envelope.data.items[0].bodyMarkdown).toBeUndefined();

    // One page at a time: the text says how to ask for the next, and the cursor gets it.
    const first = await cli(["wiki", "search", "--project", "prj_a", "--limit", "2"], { env: vars });
    expect(first).toMatchObject({ code: 0, stderr: "" });
    expect(first.stdout.split("\n")[0]).toMatch(/^ID\s+UPDATED\s+TITLE$/);
    const cursor = /More: --cursor (\S+)/.exec(first.stdout)?.[1];
    expect(cursor).toBeTruthy();
    const rest = await json(["wiki", "search", "--project", "prj_a", "--limit", "2", "--cursor", cursor!], {
      env: vars,
    });
    expect(rest.envelope.data).toMatchObject({ hasMore: false, items: [expect.anything()] });
    expect((await cli(["wiki", "search", "nothing-like-this", "--project", "prj_a"], { env: vars })).stdout).toBe(
      'No wiki pages hold "nothing-like-this".\n',
    );
    for (const limit of ["0", "201", "x"]) {
      expect(await json(["wiki", "search", "--project", "prj_a", "--limit", limit], { env: vars })).toMatchObject({
        code: 2,
        envelope: { error: { code: "invalid_argument" } },
      });
    }
    expect(await json(["wiki", "search", "setup", "--project", "prj_b"], { env: vars })).toMatchObject({
      code: 6,
      envelope: { error: { code: "not_found" } },
    });

    // The whole page, its Markdown line by line with control characters replaced.
    const shown = await cli(["wiki", "view", setup], { env: vars });
    expect(shown).toMatchObject({ code: 0, stderr: "" });
    const lines = shown.stdout.split("\n");
    expect(lines[0]).toBe("Setup guide");
    expect(lines).toContain(`ID:       ${setup}`);
    expect(lines.slice(-3)).toEqual(["Install with pnpm.", "�[2Jcleared    then run.", ""]);
    expect(await json(["wiki", "view", setup], { env: vars })).toMatchObject({
      code: 0,
      envelope: { data: { id: setup, bodyMarkdown: expect.stringContaining("pnpm") } },
    });
    expect(await json(["wiki", "view", secret], { env: vars })).toMatchObject({
      code: 6,
      envelope: { error: { code: "not_found" } },
    });
    expect(await json(["wiki", "view"], { env: vars })).toMatchObject({ code: 2 });
  });
});
