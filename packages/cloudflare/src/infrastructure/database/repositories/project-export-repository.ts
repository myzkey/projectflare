import { maskedActions } from "@projectflare/core/domain/automation";
import type { ProjectExportKind } from "@projectflare/core/domain/project-export";
import { pagedExportKinds, projectExportKinds } from "@projectflare/core/domain/project-export";
import type { ProjectExportRepository, ProjectExportRow } from "@projectflare/core/ports/project-export";
import type { SelectQueryBuilder } from "kysely";
import { database } from "../database";
import type { Env } from "../../cloudflare/env";
import type { Database } from "../schema";

type Db = ReturnType<typeof database>["db"];
// oxlint-disable-next-line typescript/no-explicit-any -- each kind selects from its own tables and joins.
type Query = SelectQueryBuilder<Database, any, any>;

/**
 * Each kind's rows of one project, as stored (members with their names and addresses), and the column paged kinds
 * are ordered and paged by. `byParent`: read a parent (task, wiki page) at a time, ordered by this parent id column
 * and then by `id`.
 */
const kinds: Record<
  ProjectExportKind,
  { query(db: Db, projectId: string): Query; id: string; order?: string[]; byParent?: string }
> = {
  project: { query: (db, projectId) => db.selectFrom("projects").selectAll().where("id", "=", projectId), id: "id" },
  members: {
    query: (db, projectId) =>
      db
        .selectFrom("project_members as m")
        .innerJoin("users as u", "u.id", "m.user_id")
        .select(["m.user_id", "m.role", "m.created_at", "u.name", "u.email"])
        .where("m.project_id", "=", projectId),
    id: "m.user_id",
  },
  statuses: {
    query: (db, projectId) => db.selectFrom("task_statuses").selectAll().where("project_id", "=", projectId),
    id: "id",
    order: ["position", "id"],
  },
  milestones: {
    query: (db, projectId) => db.selectFrom("task_milestones").selectAll().where("project_id", "=", projectId),
    id: "id",
  },
  categories: {
    query: (db, projectId) => db.selectFrom("task_categories").selectAll().where("project_id", "=", projectId),
    id: "id",
  },
  // Only the views shared with the project: one's own are personal.
  saved_views: {
    query: (db, projectId) =>
      db.selectFrom("saved_views").selectAll().where("project_id", "=", projectId).where("owner_user_id", "is", null),
    id: "id",
    order: ["position", "id"],
  },
  task_templates: {
    query: (db, projectId) => db.selectFrom("task_templates").selectAll().where("project_id", "=", projectId),
    id: "id",
    order: ["position", "id"],
  },
  labels: {
    query: (db, projectId) =>
      db
        .selectFrom("task_label_assignments as a")
        .innerJoin("tasks as t", "t.id", "a.task_id")
        .innerJoin("task_labels as l", "l.id", "a.label_id")
        .select(["a.task_id", "a.label_id", "l.name", "l.color"])
        .where("t.project_id", "=", projectId),
    id: "a.task_id",
    order: ["a.task_id", "a.label_id"],
  },
  tasks: { query: (db, projectId) => db.selectFrom("tasks").selectAll().where("project_id", "=", projectId), id: "id" },
  dependencies: {
    query: (db, projectId) =>
      db
        .selectFrom("task_dependencies as d")
        .innerJoin("tasks as t", "t.id", "d.task_id")
        .selectAll("d")
        .where("t.project_id", "=", projectId),
    id: "d.task_id",
    order: ["d.task_id", "d.depends_on_task_id"],
  },
  // The project's tasks in id order, and each one's comments in id order (indexes tasks (project_id, id) and
  // task_comments (task_id, id)): a page reads about its own rows. Ordered by comment id alone, every page would
  // read and sort all of the project's comments.
  comments: {
    query: (db, projectId) =>
      db
        .selectFrom("tasks as t")
        .innerJoin("task_comments as c", "c.task_id", "t.id")
        .selectAll("c")
        .where("t.project_id", "=", projectId),
    id: "c.id",
    byParent: "t.id",
  },
  // Wiki pages and attachments read as tasks and events do (indexes wiki_pages (project_id, id), attachments
  // (project_id, id)); wiki revisions as comments do, a page at a time (each page keeps at most 50, read through
  // idx_wiki_revisions_page_number and sorted by id).
  events: {
    query: (db, projectId) => db.selectFrom("task_events").selectAll().where("project_id", "=", projectId),
    id: "id",
  },
  wiki_pages: {
    query: (db, projectId) => db.selectFrom("wiki_pages").selectAll().where("project_id", "=", projectId),
    id: "id",
  },
  wiki_revisions: {
    query: (db, projectId) =>
      db
        .selectFrom("wiki_revisions as r")
        .innerJoin("wiki_pages as p", "p.id", "r.wiki_page_id")
        .selectAll("r")
        .where("p.project_id", "=", projectId),
    id: "r.id",
    byParent: "p.id",
  },
  attachments: {
    query: (db, projectId) => db.selectFrom("attachments").selectAll().where("project_id", "=", projectId),
    id: "id",
  },
  // AI Activity as the page shows it (ai_sessions (project_id, id), and a session's activities through their
  // session): the clients' own ids and the report counter stay out.
  ai_sessions: {
    query: (db, projectId) =>
      db
        .selectFrom("ai_sessions")
        .select([
          "id",
          "project_id",
          "actor_user_id",
          "tool",
          "title",
          "reported_state",
          "started_at",
          "last_seen_at",
          "ended_at",
        ])
        .where("project_id", "=", projectId),
    id: "id",
  },
  ai_activities: {
    query: (db, projectId) =>
      db
        .selectFrom("ai_sessions as s")
        .innerJoin("ai_activities as a", "a.session_id", "s.id")
        .select(["a.id", "a.session_id", "a.kind", "a.title", "a.summary", "a.outcome", "a.started_at", "a.ended_at"])
        .where("s.project_id", "=", projectId),
    id: "a.id",
    byParent: "s.id",
  },
  automations: {
    query: (db, projectId) => db.selectFrom("automation_rules").selectAll().where("project_id", "=", projectId),
    id: "id",
  },
};

export function createD1ProjectExportRepository(env: Env): ProjectExportRepository {
  return {
    async rows(projectId, kind, page) {
      const { query, id, order, byParent } = kinds[kind];
      let select = query(database(env).db, projectId);
      if (pagedExportKinds.has(kind)) {
        const { after } = page;
        if (after && byParent && after.parentId !== undefined) {
          const parentId = after.parentId;
          select = select
            .where(byParent, ">=", parentId)
            .where((eb) => eb.or([eb(byParent, ">", parentId), eb(id, ">", after.id)]));
        } else if (after) {
          select = select.where(id, ">", after.id);
        }
        if (byParent) select = select.orderBy(byParent);
        select = select.orderBy(id).limit(page.limit);
      } else {
        for (const column of order ?? [id]) select = select.orderBy(column);
      }
      const rows = (await select.execute()) as ProjectExportRow[];
      // An export is passed around as a file: the secrets in webhook URLs stay here.
      if (kind !== "automations") return rows;
      return rows.map((row) => ({
        ...row,
        actions_json: JSON.stringify(maskedActions(JSON.parse(String(row.actions_json)))),
      }));
    },
    async counts(projectId) {
      const counts = {} as Record<ProjectExportKind, number>;
      for (const kind of projectExportKinds) {
        const db = database(env).db;
        const row = await db
          .selectFrom(kinds[kind].query(db, projectId).as("rows"))
          .select((eb) => eb.fn.countAll<number>().as("n"))
          .executeTakeFirst();
        counts[kind] = Number(row?.n ?? 0);
      }
      return counts;
    },
  };
}
