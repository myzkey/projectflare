import { beforeEach, describe, expect, it } from "vitest";
import { createD1AttachmentRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/attachment-repository";
import { attachmentFromRow } from "../packages/cloudflare/src/infrastructure/database/repositories/attachment-mapper";
import {
  wikiPageFromRow,
  wikiRevisionSummaryFromRow,
} from "../packages/cloudflare/src/infrastructure/database/repositories/wiki-mapper";
import { createD1WikiRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/wiki-repository";
import { demoWikiPages, demoWikiRevisions } from "../packages/cloudflare/src/infrastructure/demo/sample-data";
import { presentAttachment } from "../packages/cloudflare/src/presentation/attachment-presenter";
import {
  presentWikiPage,
  presentWikiPageSummary,
  presentWikiRevision,
  presentWikiRevisionSummary,
  presentWikiSearchResult,
} from "../packages/cloudflare/src/presentation/wiki-presenter";
import { type Attachment, publicAttachment } from "../packages/core/src/domain/attachment";
import type { WikiPage, WikiRevision, WikiSlug } from "../packages/core/src/domain/wiki";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const now = "2026-06-01T09:30:00.000Z";
const stored = "2026-06-01 09:30:00";
const later = "2026-06-02T00:00:00.000Z";

const page = (overrides: Partial<WikiPage> = {}): WikiPage => ({
  id: "pg1",
  projectId: "p1",
  parentPageId: null,
  title: "Runbook",
  slug: "runbook" as WikiSlug,
  bodyMarkdown: "Restart the API",
  createdByUserId: "u1",
  updatedByUserId: "u1",
  createdAt: now,
  updatedAt: now,
  revision: 1,
  position: 1,
  ...overrides,
});

const revision = (overrides: Partial<WikiRevision> = {}): WikiRevision => ({
  id: "r1",
  pageId: "pg1",
  bodyMarkdown: "Restart the API",
  authorUserId: "u1",
  createdAt: now,
  revisionNumber: 1,
  title: "Runbook",
  ...overrides,
});

const attachment = (overrides: Partial<Attachment> = {}): Attachment => ({
  id: "a1",
  workspaceId: "w1",
  projectId: "p1",
  objectKey: "w1/p1/wiki_page/pg1/a1-shot.png",
  filename: "shot.png",
  contentType: "image/png",
  byteSize: 1234,
  ownerType: "wiki_page",
  ownerId: "pg1",
  createdByUserId: "u1",
  createdAt: now,
  ...overrides,
});

describe.each(testDialects)("the wiki aggregate's mappers on %s", (dialect) => {
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    await db.exec(`
      INSERT INTO users (id, email, name) VALUES ('u1', 'u1@example.com', 'Uma'), ('u2', 'u2@example.com', NULL);
      INSERT INTO workspaces (id, name) VALUES ('w1', 'W1');
      INSERT INTO projects (id, workspace_id, name, slug) VALUES ('p1', 'w1', 'P', 'p');
      INSERT INTO tasks (id, project_id, title, status) VALUES ('t1', 'p1', 'One', 'todo');
    `);
  });

  it("writes a page and its first revision to their columns and reads the same page back", async () => {
    const wiki = createD1WikiRepository(db.env);
    await wiki.createPage(page(), revision(), 10_000);
    expect(await db.get("SELECT * FROM wiki_pages WHERE id = 'pg1'")).toEqual({
      id: "pg1",
      project_id: "p1",
      parent_page_id: null,
      title: "Runbook",
      slug: "runbook",
      body_markdown: "Restart the API",
      created_by_user_id: "u1",
      updated_by_user_id: "u1",
      created_at: stored,
      updated_at: stored,
      revision: 1,
      position: 1,
    });
    expect(await db.get("SELECT * FROM wiki_revisions WHERE id = 'r1'")).toEqual({
      id: "r1",
      wiki_page_id: "pg1",
      body_markdown: "Restart the API",
      author_user_id: "u1",
      created_at: stored,
      revision_number: 1,
      title: "Runbook",
      restored_from_revision_id: null,
    });

    const read = await wiki.findPage("pg1");
    expect(read).toEqual(page({ createdAt: stored, updatedAt: stored }));
    expect(typeof read?.revision).toBe("number");
    const { bodyMarkdown: _body, ...summary } = read as WikiPage;
    expect(await wiki.listPageTree("p1")).toEqual([{ id: "pg1", parentPageId: null, title: "Runbook", revision: 1 }]);
    expect(await wiki.listPagePlaces("p1")).toEqual([{ id: "pg1", parentPageId: null, position: 1 }]);
    expect(await wiki.searchPages("p1", { query: null, limit: 10, after: null })).toEqual([
      { ...summary, excerpt: "Restart the API" },
    ]);
  });

  it("lists the tree's pages with only their id, parent, title and revision, in the tree's order", async () => {
    // Place first, then the most recently edited, then id; other projects' pages are not listed.
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug) VALUES ('p2', 'w1', 'Q', 'q');
      INSERT INTO wiki_pages (id, project_id, parent_page_id, title, slug, body_markdown, position, updated_at, revision)
      VALUES
        ('b', 'p1', NULL, 'B', 'b', 'body', 1, '2026-06-01 00:00:00', 1),
        ('c', 'p1', NULL, 'C', 'c', 'body', 1, '2026-06-01 00:00:00', 1),
        ('a', 'p1', NULL, 'A', 'a', 'body', 1, '2026-06-02 00:00:00', 4),
        ('d', 'p1', 'a', 'D', 'd', 'body', 0, '2026-05-01 00:00:00', 2),
        ('x', 'p2', NULL, 'X', 'x', 'body', 0, '2026-06-03 00:00:00', 1);
    `);
    const tree = await createD1WikiRepository(db.env).listPageTree("p1");
    expect(tree).toEqual([
      { id: "d", parentPageId: "a", title: "D", revision: 2 },
      { id: "a", parentPageId: null, title: "A", revision: 4 },
      { id: "b", parentPageId: null, title: "B", revision: 1 },
      { id: "c", parentPageId: null, title: "C", revision: 1 },
    ]);
    expect(typeof tree[0].revision).toBe("number");
    // Read in that order from wiki_pages_tree_idx, which holds every column the list reads.
    const listed =
      "SELECT id, parent_page_id, title, revision FROM wiki_pages WHERE project_id = 'p1' ORDER BY position, updated_at DESC, id";
    let plan: string;
    if (dialect === "d1") {
      plan = (await db.all<{ detail: string }>(`EXPLAIN QUERY PLAN ${listed}`)).map((row) => row.detail).join("\n");
    } else {
      // What autovacuum leaves (an index-only scan needs it); a table this small is otherwise read whole.
      await db.exec("VACUUM ANALYZE wiki_pages");
      await db.exec("SET enable_seqscan = off");
      plan = (await db.all<{ "QUERY PLAN": string }>(`EXPLAIN ${listed}`)).map((row) => row["QUERY PLAN"]).join("\n");
      await db.exec("RESET enable_seqscan");
    }
    expect(plan).toMatch(
      dialect === "d1" ? /COVERING INDEX wiki_pages_tree_idx/ : /Index Only Scan using wiki_pages_tree_idx/,
    );
    // No sort step (SQLite's "TEMP B-TREE FOR ORDER BY", PostgreSQL's "Sort").
    expect(plan).not.toMatch(/TEMP B-TREE|Sort/);
  });

  it("creates a page only while the project holds fewer than the limit it is given, counting in the write", async () => {
    const wiki = createD1WikiRepository(db.env);
    const nth = (n: number) =>
      [page({ id: `pg${n}`, slug: `page-${n}` as WikiSlug }), revision({ id: `r${n}`, pageId: `pg${n}` })] as const;
    await expect(wiki.createPage(...nth(1), 2)).resolves.toBe("created");
    // Pages made at once: the count and the insert are one step, so exactly one more fits.
    const results = await Promise.all([3, 4, 5].map((n) => wiki.createPage(...nth(n), 2)));
    expect(results.filter((result) => result === "created")).toHaveLength(1);
    expect(results.filter((result) => result === "limit_reached")).toHaveLength(2);
    expect(await db.get("SELECT COUNT(*) AS count FROM wiki_pages WHERE project_id = 'p1'")).toEqual({ count: 2 });
    // A refused page leaves no revision behind.
    expect(await db.get("SELECT COUNT(*) AS count FROM wiki_revisions WHERE wiki_page_id LIKE 'pg%'")).toEqual({
      count: 2,
    });
    // The limit is per project, and a taken slug is told apart from a full project.
    await db.exec("INSERT INTO projects (id, workspace_id, name, slug) VALUES ('p2', 'w1', 'Q', 'q')");
    const [other, otherRevision] = nth(6);
    await expect(wiki.createPage({ ...other, projectId: "p2" }, otherRevision, 2)).resolves.toBe("created");
    const [taken, takenRevision] = nth(7);
    await expect(
      wiki.createPage({ ...taken, projectId: "p2", slug: "page-6" as WikiSlug }, takenRevision, 2),
    ).resolves.toBe("slug_taken");
    expect(await db.get("SELECT COUNT(*) AS count FROM wiki_pages WHERE project_id = 'p2'")).toEqual({ count: 1 });
  });

  it("writes an update's patch and its revision, numbered after the revision it started from", async () => {
    const wiki = createD1WikiRepository(db.env);
    await wiki.createPage(page(), revision(), 10_000);
    await wiki.createPage(page({ id: "pg0", slug: "top" as WikiSlug }), revision({ id: "r0", pageId: "pg0" }), 10_000);
    const saved = await wiki.updatePage(
      "pg1",
      {
        title: "Runbook v2",
        slug: "runbook-v2" as WikiSlug,
        bodyMarkdown: "Restart both",
        parentPageId: "pg0",
        updatedByUserId: "u2",
        updatedAt: later,
      },
      revision({
        id: "r2",
        bodyMarkdown: "Restart both",
        authorUserId: "u2",
        createdAt: later,
        title: "Runbook v2",
        restoredFromRevisionId: "r1",
        revisionNumber: 2,
      }),
      1,
    );
    expect(saved).toBe("saved");
    expect(await db.get("SELECT * FROM wiki_pages WHERE id = 'pg1'")).toMatchObject({
      title: "Runbook v2",
      slug: "runbook-v2",
      body_markdown: "Restart both",
      parent_page_id: "pg0",
      updated_by_user_id: "u2",
      updated_at: "2026-06-02 00:00:00",
      revision: 2,
    });
    // Someone saved first: nothing changes.
    expect(
      await wiki.updatePage(
        "pg1",
        {
          title: "x",
          slug: "x" as WikiSlug,
          bodyMarkdown: "x",
          parentPageId: null,
          updatedByUserId: "u1",
          updatedAt: later,
        },
        revision({ id: "r3" }),
        1,
      ),
    ).toBe("stale");

    const revisions = await wiki.listRevisions("pg1", 10);
    expect(revisions).toEqual([
      {
        id: "r2",
        pageId: "pg1",
        authorUserId: "u2",
        authorName: null,
        createdAt: "2026-06-02 00:00:00",
        revisionNumber: 2,
        title: "Runbook v2",
        restoredFromRevisionId: "r1",
      },
      {
        id: "r1",
        pageId: "pg1",
        authorUserId: "u1",
        authorName: "Uma",
        createdAt: stored,
        revisionNumber: 1,
        title: "Runbook",
        restoredFromRevisionId: null,
      },
    ]);
    expect(typeof revisions[0]?.revisionNumber).toBe("number");
    expect(await wiki.findRevision("pg1", "r1")).toEqual({ ...revisions[1], bodyMarkdown: "Restart the API" });
    expect(await wiki.findRevision("pg0", "r1")).toBeNull();

    await wiki.arrangePages([{ id: "pg1", parentPageId: null, position: 5 }]);
    expect(await db.get("SELECT parent_page_id, position FROM wiki_pages WHERE id = 'pg1'")).toEqual({
      parent_page_id: null,
      position: 5,
    });
  });

  it("writes an attachment's fields to its columns and reads it back, with its owner's organization and project", async () => {
    const attachments = createD1AttachmentRepository(db.env);
    await db.exec(`INSERT INTO wiki_pages (id, project_id, title, slug) VALUES ('pg1', 'p1', 'Runbook', 'runbook');`);
    await attachments.create(attachment());
    expect(await db.get("SELECT * FROM attachments WHERE id = 'a1'")).toEqual({
      id: "a1",
      workspace_id: "w1",
      project_id: "p1",
      object_key: "w1/p1/wiki_page/pg1/a1-shot.png",
      filename: "shot.png",
      content_type: "image/png",
      byte_size: 1234,
      attachable_type: "wiki_page",
      attachable_id: "pg1",
      created_by_user_id: "u1",
      created_at: now,
    });
    const read = await attachments.findById("a1");
    expect(read).toEqual(attachment());
    expect(typeof read?.byteSize).toBe("number");
    expect(await attachments.listForOwner("wiki_page", "pg1")).toEqual([attachment()]);
    expect(await attachments.listForOwner("task", "pg1")).toEqual([]);
    expect(await attachments.findOwner("wiki_page", "pg1")).toEqual({ workspaceId: "w1", projectId: "p1" });
    expect(await attachments.findOwner("task", "t1")).toEqual({ workspaceId: "w1", projectId: "p1" });
    expect(await attachments.findOwner("task", "nope")).toBeNull();
  });
});

describe("the wiki's mappers and presenters", () => {
  const row = {
    id: "pg1",
    project_id: "p1",
    parent_page_id: null,
    title: "Runbook",
    slug: "runbook",
    body_markdown: "Restart the API",
    created_by_user_id: "u1",
    updated_by_user_id: null,
    created_at: stored,
    updated_at: stored,
    revision: 3,
    position: 2,
  };

  it("gives back the JSON clients have always read: the row's keys", () => {
    const read = wikiPageFromRow(row);
    expect(read).toMatchObject({ projectId: "p1", bodyMarkdown: "Restart the API", position: 2 });
    expect(presentWikiPage(read)).toEqual(row);
    expect(Object.keys(presentWikiPage(read))).toEqual(Object.keys(row));
    const { body_markdown: _body, ...summary } = row;
    expect(presentWikiPageSummary(read)).toEqual(summary);
    expect(presentWikiSearchResult({ ...read, excerpt: "Restart" })).toEqual({ ...summary, excerpt: "Restart" });
  });

  it("reads numbers PostgreSQL may give as text as numbers", () => {
    expect(wikiPageFromRow({ ...row, revision: "3", position: "2" })).toMatchObject({ revision: 3, position: 2 });
    expect(
      wikiRevisionSummaryFromRow({
        id: "r1",
        wiki_page_id: "pg1",
        author_user_id: null,
        created_at: stored,
        revision_number: "4",
      }),
    ).toMatchObject({ revisionNumber: 4, title: null, restoredFromRevisionId: null, authorName: null });
  });

  it("shows revisions with snake_case keys, the list without bodies", () => {
    const summaryJson = {
      id: "r1",
      wiki_page_id: "pg1",
      author_user_id: "u1",
      created_at: stored,
      revision_number: 1,
      title: "Runbook",
      restored_from_revision_id: null,
      author_name: "Uma",
    };
    const summary = wikiRevisionSummaryFromRow(summaryJson);
    expect(presentWikiRevisionSummary(summary)).toEqual(summaryJson);
    expect(presentWikiRevision({ ...summary, bodyMarkdown: "x" })).toEqual({ ...summaryJson, body_markdown: "x" });
  });

  it("leaves out what the demo's sample page and revision do not carry", () => {
    const [sample] = demoWikiPages("prj_launch");
    expect(Object.keys(presentWikiPage(sample as WikiPage)).sort()).toEqual(
      [
        "id",
        "project_id",
        "parent_page_id",
        "title",
        "slug",
        "body_markdown",
        "created_by_user_id",
        "updated_by_user_id",
        "created_at",
        "updated_at",
        "revision",
      ].sort(),
    );
    const [demoRevision] = demoWikiRevisions("wiki_overview");
    expect(Object.keys(presentWikiRevision(demoRevision as WikiRevision)).sort()).toEqual(
      ["id", "wiki_page_id", "body_markdown", "author_user_id", "author_name", "created_at"].sort(),
    );
  });

  it("shows an attachment with its columns' keys, its link and its Markdown", () => {
    const attachmentRow = {
      id: "a1",
      workspace_id: "w1",
      project_id: "p1",
      object_key: "w1/p1/task/t1/a1-clip.mp4",
      filename: "clip.mp4",
      content_type: "video/mp4",
      byte_size: "2048",
      attachable_type: "task",
      attachable_id: "t1",
      created_by_user_id: null,
      created_at: now,
    };
    const read = attachmentFromRow(attachmentRow);
    expect(read).toMatchObject({ ownerType: "task", ownerId: "t1", byteSize: 2048 });
    expect(presentAttachment(publicAttachment(read))).toEqual({
      ...attachmentRow,
      byte_size: 2048,
      url: "/api/attachments/a1/content",
      markdown: "[clip.mp4](/api/attachments/a1/content)",
    });
  });
});
