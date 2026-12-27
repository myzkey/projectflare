import { containsPattern } from "../text-match";
import {
  type WikiPage,
  type WikiPagePlace,
  type WikiPageSummary,
  type WikiRevision,
  type WikiRevisionSummary,
  type WikiSearchResult,
  wikiRevisionCharactersKept,
  wikiRevisionsKept,
} from "@projectflare/core/domain/wiki";
import type { WikiPageUpdatePatch, WikiRepository, WikiUseCasePorts } from "@projectflare/core/ports/wiki";
import { sql as sqlQuery } from "kysely";
import { database, hasDatabase, sqlTimestamp } from "../database";
import type { Env } from "../../cloudflare/env";
import { systemClock } from "../../clock";

export function createWikiUseCasePorts(env: Env): WikiUseCasePorts {
  return {
    ids: { create: () => crypto.randomUUID() },
    clock: systemClock,
    wiki: createD1WikiRepository(env),
  };
}

const pageColumns = [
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
  "position",
] as const;

const summaryColumns = pageColumns.filter(
  (column): column is Exclude<(typeof pageColumns)[number], "body_markdown"> => column !== "body_markdown",
);

/**
 * Deletes a page's oldest revisions past the newest `wikiRevisionsKept`, or once the bodies counted from the newest
 * pass `wikiRevisionCharactersKept` characters. The newest is always kept. Same SQL on both databases.
 */
const pruneRevisions = (pageId: string) => {
  const newestFirst = sqlQuery`ORDER BY COALESCE(revision_number, 0) DESC, created_at DESC, id DESC`;
  return sqlQuery`DELETE FROM wiki_revisions WHERE id IN (
    SELECT id FROM (
      SELECT id,
             ROW_NUMBER() OVER (${newestFirst}) AS n,
             SUM(length(body_markdown)) OVER (${newestFirst} ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS total
      FROM wiki_revisions WHERE wiki_page_id = ${pageId}
    ) ranked
    WHERE n > 1 AND (n > ${wikiRevisionsKept} OR total > ${wikiRevisionCharactersKept})
  )`;
};

/** How much of a page's body a search result shows, in characters. */
const excerptLength = 200;

export function createD1WikiRepository(env: Env): WikiRepository {
  const sql = () => database(env);
  const revisions = () =>
    sql()
      .db.selectFrom("wiki_revisions as r")
      .leftJoin("users as u", "u.id", "r.author_user_id")
      .select([
        "r.id",
        "r.wiki_page_id",
        "r.author_user_id",
        "r.created_at",
        "r.revision_number",
        "r.title",
        "r.restored_from_revision_id",
        "u.name as author_name",
      ]);

  return {
    listPages: async (projectId) => {
      if (!hasDatabase(env)) return [];
      return (await sql()
        .db.selectFrom("wiki_pages")
        .select(pageColumns)
        .where("project_id", "=", projectId)
        .orderBy("position")
        .orderBy("updated_at", "desc")
        .orderBy("id")
        .execute()) as WikiPage[];
    },
    listPageSummaries: async (projectId) => {
      if (!hasDatabase(env)) return [];
      return (await sql()
        .db.selectFrom("wiki_pages")
        .select(summaryColumns)
        .where("project_id", "=", projectId)
        .orderBy("position")
        .orderBy("updated_at", "desc")
        .orderBy("id")
        .execute()) as WikiPageSummary[];
    },
    listPagePlaces: async (projectId) => {
      if (!hasDatabase(env)) return [];
      return (await sql()
        .db.selectFrom("wiki_pages")
        .select(["id", "parent_page_id", "position"])
        .where("project_id", "=", projectId)
        .orderBy("position")
        .orderBy("updated_at", "desc")
        .orderBy("id")
        .execute()) as WikiPagePlace[];
    },
    searchPages: async (projectId, search) => {
      if (!hasDatabase(env)) return [];
      const { dialect } = sql();
      // The text in lower case as `containsPattern` compares it (A–Z only, on both databases).
      const folded = (column: "title" | "body_markdown") =>
        dialect === "postgres"
          ? sqlQuery<string>`lower(${sqlQuery.ref(column)} COLLATE "C")`
          : sqlQuery<string>`lower(${sqlQuery.ref(column)})`;
      let query = sql()
        .db.selectFrom("wiki_pages")
        .select(summaryColumns)
        .select(sqlQuery<string>`substr(body_markdown, 1, ${excerptLength})`.as("excerpt"))
        .where("project_id", "=", projectId);
      if (search.query) {
        const pattern = containsPattern(search.query);
        query = query.where(
          sqlQuery<boolean>`(${folded("title")} LIKE ${pattern} ESCAPE '\\' OR ${folded("body_markdown")} LIKE ${pattern} ESCAPE '\\')`,
        );
      }
      if (search.after) {
        // Places go up and edits go back in time (newest first), then ids go up.
        const { position, updatedAt, id } = search.after;
        query = query.where((eb) =>
          eb.or([
            eb("position", ">", position),
            eb.and([eb("position", "=", position), eb("updated_at", "<", updatedAt)]),
            eb.and([eb("position", "=", position), eb("updated_at", "=", updatedAt), eb("id", ">", id)]),
          ]),
        );
      }
      return (await query
        .orderBy("position")
        .orderBy("updated_at", "desc")
        .orderBy("id")
        .limit(search.limit)
        .execute()) as WikiSearchResult[];
    },
    findPage: async (pageId) => {
      if (!hasDatabase(env)) return null;
      return ((await sql()
        .db.selectFrom("wiki_pages")
        .select(pageColumns)
        .where("id", "=", pageId)
        .executeTakeFirst()) ?? null) as WikiPage | null;
    },
    takenSlugs: async (projectId, slugs, exceptPageId) => {
      if (!hasDatabase(env) || !slugs.length) return [];
      let query = sql()
        .db.selectFrom("wiki_pages")
        .select("slug")
        .where("project_id", "=", projectId)
        .where("slug", "in", slugs);
      if (exceptPageId) query = query.where("id", "<>", exceptPageId);
      return (await query.execute()).map((row) => row.slug);
    },
    createPage: async (page, revision) => {
      if (!hasDatabase(env)) return;
      const { db, batch } = sql();
      await batch([
        db.insertInto("wiki_pages").values({
          id: page.id,
          project_id: page.project_id,
          parent_page_id: page.parent_page_id,
          title: page.title,
          slug: page.slug,
          body_markdown: page.body_markdown,
          created_by_user_id: page.created_by_user_id,
          updated_by_user_id: page.updated_by_user_id,
          position: page.position ?? 0,
          created_at: sqlTimestamp(page.created_at),
          updated_at: sqlTimestamp(page.updated_at),
        }),
        db.insertInto("wiki_revisions").values({
          id: revision.id,
          wiki_page_id: revision.wiki_page_id,
          body_markdown: revision.body_markdown,
          author_user_id: revision.author_user_id,
          revision_number: 1,
          title: page.title,
          created_at: sqlTimestamp(revision.created_at),
        }),
      ]);
    },
    arrangePages: async (pages) => {
      if (!hasDatabase(env) || !pages.length) return;
      const { db, batch } = sql();
      await batch(
        pages.map((page) =>
          db
            .updateTable("wiki_pages")
            .set({ parent_page_id: page.parent_page_id, position: page.position })
            .where("id", "=", page.id),
        ),
      );
    },
    updatePage: async (pageId, patch: WikiPageUpdatePatch, revision, baseRevision) => {
      if (!hasDatabase(env)) return true;
      const { db, batch, dialect } = sql();
      // The update only applies to the revision the edit started from; the revision row is written only if it did.
      const update = (trx: typeof db) =>
        trx
          .updateTable("wiki_pages")
          .set((eb) => ({
            title: patch.title,
            slug: patch.slug,
            body_markdown: patch.body_markdown,
            parent_page_id: patch.parent_page_id,
            updated_by_user_id: patch.updated_by_user_id,
            updated_at: sqlTimestamp(patch.updated_at),
            revision: eb("revision", "+", 1),
          }))
          .where("id", "=", pageId)
          .where("revision", "=", baseRevision);
      const row = {
        id: revision.id,
        wiki_page_id: revision.wiki_page_id,
        body_markdown: revision.body_markdown,
        author_user_id: revision.author_user_id,
        revision_number: baseRevision + 1,
        title: revision.title ?? patch.title,
        restored_from_revision_id: revision.restored_from_revision_id ?? null,
        created_at: sqlTimestamp(revision.created_at),
      };

      if (dialect === "postgres") {
        return db.transaction().execute(async (trx) => {
          const updated = await update(trx).executeTakeFirst();
          if (Number(updated.numUpdatedRows) !== 1) return false;
          await trx.insertInto("wiki_revisions").values(row).execute();
          await pruneRevisions(pageId).execute(trx);
          return true;
        });
      }
      // D1: one batch (transaction); the insert is skipped unless the update changed a row.
      const [updated] = await batch([
        update(db),
        sqlQuery`INSERT INTO wiki_revisions (id, wiki_page_id, body_markdown, author_user_id, revision_number, title,
                   restored_from_revision_id, created_at)
                 SELECT ${row.id}, ${row.wiki_page_id}, ${row.body_markdown}, ${row.author_user_id},
                        ${row.revision_number}, ${row.title}, ${row.restored_from_revision_id}, ${row.created_at}
                 WHERE changes() = 1`.compile(db),
        pruneRevisions(pageId).compile(db),
      ]);
      return Number(updated?.numAffectedRows ?? 0) === 1;
    },
    findRevision: async (pageId, revisionId) => {
      if (!hasDatabase(env)) return null;
      return ((await revisions()
        .select("r.body_markdown")
        .where("r.wiki_page_id", "=", pageId)
        .where("r.id", "=", revisionId)
        .executeTakeFirst()) ?? null) as WikiRevision | null;
    },
    listRevisions: async (pageId, limit) => {
      if (!hasDatabase(env)) return [];
      return (await revisions()
        .where("r.wiki_page_id", "=", pageId)
        .orderBy("r.revision_number", "desc")
        .orderBy("r.created_at", "desc")
        .limit(limit)
        .execute()) as WikiRevisionSummary[];
    },
  };
}
