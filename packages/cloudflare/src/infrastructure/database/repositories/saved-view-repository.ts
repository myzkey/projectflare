import type { SavedViewRepository, SavedViewUseCasePorts } from "@projectflare/core/ports/saved-views";
import { database } from "../database";
import type { Env } from "../../cloudflare/env";
import { systemClock } from "../../clock";
import {
  savedViewColumns as columns,
  savedViewFromRow,
  savedViewPatchToRow,
  type SavedViewRow,
  savedViewToRow,
} from "./saved-view-mapper";

export function createSavedViewUseCasePorts(env: Env): SavedViewUseCasePorts {
  return {
    views: createSavedViewRepository(env),
    ids: { create: () => crypto.randomUUID() },
    clock: systemClock,
  };
}

export function createSavedViewRepository(env: Env): SavedViewRepository {
  return {
    async listOwnAndShared(projectId, userId) {
      const rows = await database(env)
        .db.selectFrom("saved_views")
        .select(columns)
        .where("project_id", "=", projectId)
        .where((eb) => eb.or([eb("owner_user_id", "=", userId), eb("owner_user_id", "is", null)]))
        .orderBy("position")
        .orderBy("created_at")
        .execute();
      return rows.map((row) => savedViewFromRow(row as SavedViewRow));
    },
    async find(viewId) {
      const row = await database(env)
        .db.selectFrom("saved_views")
        .select(columns)
        .where("id", "=", viewId)
        .executeTakeFirst();
      return row ? savedViewFromRow(row as SavedViewRow) : null;
    },
    async create(view) {
      await database(env).db.insertInto("saved_views").values(savedViewToRow(view)).execute();
    },
    async update(viewId, fields) {
      await database(env)
        .db.updateTable("saved_views")
        .set(savedViewPatchToRow(fields))
        .where("id", "=", viewId)
        .execute();
    },
    async delete(viewId) {
      await database(env).db.deleteFrom("saved_views").where("id", "=", viewId).execute();
    },
    async reorder(ids) {
      if (!ids.length) return;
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
