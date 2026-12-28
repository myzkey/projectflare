import { containsPattern } from "../text-match";
import { wikiRevisionCharactersKept, wikiRevisionsKept } from "@projectflare/core/domain/wiki";
import type { WikiRepository, WikiUseCasePorts } from "@projectflare/core/ports/wiki";
import { sql as sqlQuery } from "kysely";
import { isUniqueViolation } from "../constraint-errors";
import { database } from "../database";
import { insertWithinProjectLimit } from "../within-limit";
import {
  wikiPageColumns as pageColumns,
  wikiPageFromRow,
  wikiPagePatchToRow,
  wikiPagePlaceFromRow,
  wikiPagePlaceToRow,
  wikiPageSummaryColumns as summaryColumns,
  wikiPageToRow,
  wikiRevisionFromRow,
  wikiRevisionSummaryFromRow,
  wikiRevisionToRow,
  wikiSearchResultFromRow,
  wikiTreePageColumns,
  wikiTreePageFromRow,
} from "./wiki-mapper";
import type { Env } from "../../cloudflare/env";
import { systemClock } from "../../clock";

export function createWikiUseCasePorts(env: Env): WikiUseCasePorts {
  return {
    ids: { create: () => crypto.randomUUID() },
    clock: systemClock,
    wiki: createD1WikiRepository(env),
  };
}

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
    listPageTree: async (projectId) => {
      // The order an index on (project_id, position, updated_at DESC, id) gives, without a sort (migrations 0042 and
      // postgres 0034); it holds these columns too, so the rows and their bodies are not read.
      return (
        await sql()
          .db.selectFrom("wiki_pages")
          .select(wikiTreePageColumns)
          .where("project_id", "=", projectId)
          .orderBy("position")
          .orderBy("updated_at", "desc")
          .orderBy("id")
          .execute()
      ).map(wikiTreePageFromRow);
    },
    listPagePlaces: async (projectId) => {
      return (
        await sql()
          .db.selectFrom("wiki_pages")
          .select(["id", "parent_page_id", "position"])
          .where("project_id", "=", projectId)
          .orderBy("position")
          .orderBy("updated_at", "desc")
          .orderBy("id")
          .execute()
      ).map(wikiPagePlaceFromRow);
    },
    searchPages: async (projectId, search) => {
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
      return (
        await query.orderBy("position").orderBy("updated_at", "desc").orderBy("id").limit(search.limit).execute()
      ).map(wikiSearchResultFromRow);
    },
    findPage: async (pageId) => {
      const row = await sql()
        .db.selectFrom("wiki_pages")
        .select(pageColumns)
        .where("id", "=", pageId)
        .executeTakeFirst();
      return row ? wikiPageFromRow(row) : null;
    },
    takenSlugs: async (projectId, slugs, exceptPageId) => {
      if (!slugs.length) return [];
      let query = sql()
        .db.selectFrom("wiki_pages")
        .select("slug")
        .where("project_id", "=", projectId)
        .where("slug", "in", slugs);
      if (exceptPageId) query = query.where("id", "<>", exceptPageId);
      return (await query.execute()).map((row) => row.slug);
    },
    // A slug another page of the project took at the same time (the (project_id, slug) key): "slug_taken", nothing
    // stored. A project that already holds `maxPages` pages: "limit_reached", nothing stored.
    createPage: async (page, revision, maxPages) => {
      try {
        const created = await insertWithinProjectLimit(sql(), {
          table: "wiki_pages",
          row: wikiPageToRow(page),
          projectId: page.projectId,
          max: maxPages,
          after: {
            table: "wiki_revisions",
            row: wikiRevisionToRow(revision, { revisionNumber: 1, title: page.title }),
          },
        });
        return created ? "created" : "limit_reached";
      } catch (error) {
        if (isUniqueViolation(error, "slug")) return "slug_taken";
        throw error;
      }
    },
    arrangePages: async (pages) => {
      if (!pages.length) return;
      const { db, batch } = sql();
      await batch(
        pages.map((page) => db.updateTable("wiki_pages").set(wikiPagePlaceToRow(page)).where("id", "=", page.id)),
      );
    },
    updatePage: async (pageId, patch, revision, baseRevision) => {
      const { db, batch, dialect } = sql();
      // The update only applies to the revision the edit started from; the revision row is written only if it did.
      const update = (trx: typeof db) =>
        trx
          .updateTable("wiki_pages")
          .set((eb) => ({ ...wikiPagePatchToRow(patch), revision: eb("revision", "+", 1) }))
          .where("id", "=", pageId)
          .where("revision", "=", baseRevision);
      const row = wikiRevisionToRow(revision, { revisionNumber: baseRevision + 1, title: patch.title });

      try {
        if (dialect === "postgres") {
          return await db.transaction().execute(async (trx) => {
            const updated = await update(trx).executeTakeFirst();
            if (Number(updated.numUpdatedRows) !== 1) return "stale";
            await trx.insertInto("wiki_revisions").values(row).execute();
            await pruneRevisions(pageId).execute(trx);
            return "saved";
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
        return Number(updated?.numAffectedRows ?? 0) === 1 ? "saved" : "stale";
      } catch (error) {
        // Another page of the project took the slug since the use case checked it: nothing was saved.
        if (isUniqueViolation(error, "slug")) return "slug_taken";
        throw error;
      }
    },
    findRevision: async (pageId, revisionId) => {
      const row = await revisions()
        .select("r.body_markdown")
        .where("r.wiki_page_id", "=", pageId)
        .where("r.id", "=", revisionId)
        .executeTakeFirst();
      return row ? wikiRevisionFromRow(row) : null;
    },
    listRevisions: async (pageId, limit) => {
      return (
        await revisions()
          .where("r.wiki_page_id", "=", pageId)
          .orderBy("r.revision_number", "desc")
          .orderBy("r.created_at", "desc")
          .limit(limit)
          .execute()
      ).map(wikiRevisionSummaryFromRow);
    },
  };
}
