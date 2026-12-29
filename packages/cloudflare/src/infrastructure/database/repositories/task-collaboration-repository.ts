import { summarizeCommentReactions, type TaskComment } from "@projectflare/core/domain/task-collaboration";
import type {
  TaskCollaborationRepository,
  TaskCollaborationUseCasePorts,
} from "@projectflare/core/ports/task-collaboration";
import { sql as sqlQuery } from "kysely";
import { codeUnitOrder, database, sqlIn, sqlTimestamp } from "../database";
import type { Env } from "../../cloudflare/env";
import { systemClock } from "../../clock";
import { createD1CustomEmojiRepository } from "./custom-emoji-repository";
import {
  taskCommentFromRow,
  taskCommentToRow,
  taskDependencyFromRow,
  taskDependencyToRow,
} from "./task-collaboration-mapper";

export function createTaskCollaborationUseCasePorts(env: Env): TaskCollaborationUseCasePorts {
  return {
    ids: { create: () => crypto.randomUUID() },
    clock: systemClock,
    collaboration: createD1TaskCollaborationRepository(env),
    customEmojis: createD1CustomEmojiRepository(env),
  };
}

export function createD1TaskCollaborationRepository(env: Env): TaskCollaborationRepository {
  const sql = () => database(env);
  /** The comments with their reactions, read in one query for all of them, oldest reaction first. */
  const withReactions = async (comments: TaskComment[]): Promise<TaskComment[]> => {
    if (!comments.length) return comments;
    const { db, dialect } = sql();
    const rows = await db
      .selectFrom("task_comment_reactions as r")
      .leftJoin("users as u", "u.id", "r.user_id")
      .select(["r.comment_id", "r.user_id", "r.content", "u.name as user_name"])
      .where(
        sqlIn(
          dialect,
          "r.comment_id",
          comments.map((comment) => comment.id),
        ),
      )
      .orderBy("r.created_at")
      .orderBy(codeUnitOrder(dialect, "r.user_id"))
      .execute();
    const summaries = summarizeCommentReactions(
      rows.map((row) => ({
        commentId: row.comment_id,
        userId: row.user_id,
        userName: row.user_name,
        content: row.content,
      })),
    );
    return comments.map((comment) => ({ ...comment, reactions: summaries.get(comment.id) ?? [] }));
  };
  const dependencies = () =>
    sql()
      .db.selectFrom("task_dependencies as d")
      .innerJoin("tasks as t", "t.id", "d.task_id")
      .innerJoin("tasks as parent", "parent.id", "d.depends_on_task_id")
      .select([
        "d.task_id",
        "d.depends_on_task_id",
        "t.title as task_title",
        "parent.title as depends_on_title",
        "d.created_at",
      ])
      .orderBy("d.created_at", "desc")
      .orderBy("d.task_id", "asc")
      .orderBy("d.depends_on_task_id", "asc");

  return {
    listProjectDependencies: async (projectId) => {
      return (await dependencies().where("t.project_id", "=", projectId).execute()).map(taskDependencyFromRow);
    },
    listProjectDependencyEdges: async (projectId) => {
      // No titles: neither task is read but to find the project's dependencies.
      const rows = await sql()
        .db.selectFrom("task_dependencies as d")
        .innerJoin("tasks as t", "t.id", "d.task_id")
        .select(["d.task_id", "d.depends_on_task_id"])
        .where("t.project_id", "=", projectId)
        .orderBy("d.created_at", "desc")
        .orderBy("d.task_id", "asc")
        .orderBy("d.depends_on_task_id", "asc")
        .execute();
      return rows.map((row) => ({ taskId: row.task_id, dependsOnTaskId: row.depends_on_task_id }));
    },
    listTaskDependencies: async (taskId) => {
      return (await dependencies().where("d.task_id", "=", taskId).execute()).map(taskDependencyFromRow);
    },
    listDependenciesAround: async (taskId) => {
      // Two lookups, each from an index (the primary key, task_dependencies_depends_on_idx), rather than one OR.
      const [waitsFor, blocks] = await Promise.all([
        dependencies().where("d.task_id", "=", taskId).execute(),
        dependencies().where("d.depends_on_task_id", "=", taskId).execute(),
      ]);
      return [...waitsFor, ...blocks].map(taskDependencyFromRow);
    },
    dependencyVersion: async (projectId) => {
      const row = await sql()
        .db.selectFrom("projects")
        .select("dependency_version")
        .where("id", "=", projectId)
        .executeTakeFirst();
      return Number(row?.dependency_version ?? 0);
    },
    createDependency: async (dependency, guard) => {
      const { db, batch, dialect } = sql();
      const row = taskDependencyToRow(dependency);
      const insert = (trx: typeof db) =>
        trx
          .insertInto("task_dependencies")
          .values(row)
          .onConflict((oc) => oc.doNothing());
      if (!guard) {
        await insert(db).execute();
        return true;
      }
      // Raises the version only if it is still the one the use case read the dependencies at.
      const bump = (trx: typeof db) =>
        trx
          .updateTable("projects")
          .set((eb) => ({ dependency_version: eb("dependency_version", "+", 1) }))
          .where("id", "=", guard.projectId)
          .where("dependency_version", "=", guard.version);
      if (dialect === "postgres") {
        // The UPDATE locks the project's row until the commit; one that waited for another re-reads the row it
        // updates (READ COMMITTED), sees the raised version and changes nothing.
        return db.transaction().execute(async (trx) => {
          const bumped = await bump(trx).executeTakeFirst();
          if (Number(bumped.numUpdatedRows) !== 1) return false;
          await insert(trx).execute();
          return true;
        });
      }
      // D1: one batch (run alone); the insert is skipped unless the version was raised.
      const [bumped] = await batch([
        bump(db),
        sqlQuery`INSERT INTO task_dependencies (task_id, depends_on_task_id, created_at)
                 SELECT ${row.task_id}, ${row.depends_on_task_id}, ${row.created_at}
                 WHERE changes() = 1 ON CONFLICT DO NOTHING`.compile(db),
      ]);
      return Number(bumped?.numAffectedRows ?? 0) === 1;
    },
    findTaskProjectId: async (taskId) => {
      const row = await sql().db.selectFrom("tasks").select("project_id").where("id", "=", taskId).executeTakeFirst();
      return row?.project_id ?? null;
    },
    listComments: async (taskId, options) => {
      let query = sql()
        .db.selectFrom("task_comments as c")
        .leftJoin("users as u", "u.id", "c.author_user_id")
        .selectAll("c")
        .select("u.name as author_name")
        .where("c.task_id", "=", taskId);
      // Ties by id in code unit order, as core's timeline merges comments with changes (mergeTaskTimeline).
      const id = codeUnitOrder(sql().dialect, "c.id");
      const before = options.before;
      if (before) {
        query = query.where((eb) =>
          eb.or([
            eb("c.created_at", "<", before.createdAt),
            eb.and([eb("c.created_at", "=", before.createdAt), eb(id, "<", before.id)]),
          ]),
        );
      }
      const rows = await query.orderBy("c.created_at", "desc").orderBy(id, "desc").limit(options.limit).execute();
      return withReactions(rows.map((row) => taskCommentFromRow(row)));
    },
    createComment: async (comment) => {
      await sql().db.insertInto("task_comments").values(taskCommentToRow(comment)).execute();
    },
    findComment: async (commentId) => {
      const row = await sql()
        .db.selectFrom("task_comments as c")
        .leftJoin("users as u", "u.id", "c.author_user_id")
        .selectAll("c")
        .select("u.name as author_name")
        .where("c.id", "=", commentId)
        .executeTakeFirst();
      return row ? ((await withReactions([taskCommentFromRow(row)]))[0] ?? null) : null;
    },
    addCommentReaction: async (reaction) => {
      await sql()
        .db.insertInto("task_comment_reactions")
        .values({
          comment_id: reaction.commentId,
          user_id: reaction.userId,
          content: reaction.content,
          custom_emoji_id: reaction.customEmojiId,
          created_at: sqlTimestamp(reaction.createdAt),
        })
        .onConflict((oc) => oc.columns(["comment_id", "user_id", "content"]).doNothing())
        .execute();
    },
    removeCommentReaction: async (reaction) => {
      await sql()
        .db.deleteFrom("task_comment_reactions")
        .where("comment_id", "=", reaction.commentId)
        .where("user_id", "=", reaction.userId)
        .where("content", "=", reaction.content)
        .execute();
    },
    updateComment: async (commentId, body, updatedAt) => {
      await sql()
        .db.updateTable("task_comments")
        .set({ body, updated_at: updatedAt })
        .where("id", "=", commentId)
        .execute();
    },
    findTaskWorkspaceId: async (taskId) => {
      const row = await sql()
        .db.selectFrom("tasks as t")
        .innerJoin("projects as p", "p.id", "t.project_id")
        .select("p.workspace_id")
        .where("t.id", "=", taskId)
        .executeTakeFirst();
      return row?.workspace_id ?? null;
    },
    findTaskNotificationTarget: async (taskId) => {
      const row = await sql()
        .db.selectFrom("tasks")
        .select(["project_id", "title"])
        .where("id", "=", taskId)
        .executeTakeFirst();
      return row ? { projectId: row.project_id, title: row.title } : null;
    },
  };
}
