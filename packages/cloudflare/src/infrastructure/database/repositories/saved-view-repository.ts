import { parseViewState, type SavedView } from "@projectflare/core/domain/saved-view";
import type { SavedViewRepository, SavedViewUseCasePorts } from "@projectflare/core/ports/saved-views";
import { database, hasDatabase } from "../database";
import type { Env } from "../../cloudflare/env";
import { systemClock } from "../../clock";

export function createSavedViewUseCasePorts(env: Env): SavedViewUseCasePorts {
  return {
    views: createSavedViewRepository(env),
    ids: { create: () => crypto.randomUUID() },
    clock: systemClock,
  };
}

type Row = Omit<SavedView, "state" | "layout" | "position"> & { layout: string; state_json: string; position: number };

function toView({ state_json, ...row }: Row): SavedView {
  return {
    ...row,
    layout: row.layout as SavedView["layout"],
    position: Number(row.position),
    state: parseViewState(state_json),
  };
}

const columns = [
  "id",
  "project_id",
  "owner_user_id",
  "name",
  "layout",
  "state_json",
  "position",
  "created_by_user_id",
  "created_at",
  "updated_at",
] as const;

export function createSavedViewRepository(env: Env): SavedViewRepository {
  return {
    async listOwnAndShared(projectId, userId) {
      if (!hasDatabase(env)) return [];
      const rows = await database(env)
        .db.selectFrom("saved_views")
        .select(columns)
        .where("project_id", "=", projectId)
        .where((eb) => eb.or([eb("owner_user_id", "=", userId), eb("owner_user_id", "is", null)]))
        .orderBy("position")
        .orderBy("created_at")
        .execute();
      return rows.map((row) => toView(row as Row));
    },
    async find(viewId) {
      if (!hasDatabase(env)) return null;
      const row = await database(env)
        .db.selectFrom("saved_views")
        .select(columns)
        .where("id", "=", viewId)
        .executeTakeFirst();
      return row ? toView(row as Row) : null;
    },
    async create(view) {
      if (!hasDatabase(env)) return;
      await database(env)
        .db.insertInto("saved_views")
        .values({
          id: view.id,
          project_id: view.project_id,
          owner_user_id: view.owner_user_id,
          name: view.name,
          layout: view.layout,
          state_json: JSON.stringify(view.state),
          position: view.position,
          created_by_user_id: view.created_by_user_id,
          created_at: view.created_at,
          updated_at: view.updated_at,
        })
        .execute();
    },
    async update(viewId, fields) {
      if (!hasDatabase(env)) return;
      await database(env)
        .db.updateTable("saved_views")
        .set({
          name: fields.name,
          layout: fields.layout,
          state_json: JSON.stringify(fields.state),
          owner_user_id: fields.owner_user_id,
          position: fields.position,
          updated_at: fields.updated_at,
        })
        .where("id", "=", viewId)
        .execute();
    },
    async delete(viewId) {
      if (!hasDatabase(env)) return;
      await database(env).db.deleteFrom("saved_views").where("id", "=", viewId).execute();
    },
    async reorder(ids) {
      if (!hasDatabase(env) || !ids.length) return;
      const { db, batch } = database(env);
      await batch(
        ids.map((id, index) =>
          db
            .updateTable("saved_views")
            .set({ position: index + 1 })
            .where("id", "=", id),
        ),
      );
    },
  };
}
