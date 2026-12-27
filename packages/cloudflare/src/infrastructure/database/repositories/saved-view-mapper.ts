/**
 * A saved view's row and core's SavedView entity, both ways, for D1 and PostgreSQL alike (the same columns): the one
 * place that knows `saved_views`' columns (snake_case, its state as JSON text, its position a number PostgreSQL may
 * give as text).
 */
import { parseViewState, type SavedView } from "@projectflare/core/domain/saved-view";
import type { SavedViewRepository } from "@projectflare/core/ports/saved-views";
import type { Insertable, Updateable } from "kysely";
import type { Database } from "../database";

type SavedViewColumns = Database["saved_views"];

/** A view as a read gives it (every column). */
export type SavedViewRow = {
  id: string;
  project_id: string;
  owner_user_id: string | null;
  name: string;
  layout: string;
  state_json: string;
  position: number | string;
  created_by_user_id: string | null;
  created_at: string;
  updated_at: string;
};

export const savedViewColumns = [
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

export function savedViewFromRow(row: SavedViewRow): SavedView {
  return {
    id: row.id,
    projectId: row.project_id,
    ownerUserId: row.owner_user_id,
    name: row.name,
    // Checked when it was written (a CHECK mirrors core's layouts).
    layout: row.layout as SavedView["layout"],
    state: parseViewState(row.state_json),
    position: Number(row.position),
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function savedViewToRow(view: SavedView): Insertable<SavedViewColumns> {
  return {
    id: view.id,
    project_id: view.projectId,
    owner_user_id: view.ownerUserId,
    name: view.name,
    layout: view.layout,
    state_json: JSON.stringify(view.state),
    position: view.position,
    created_by_user_id: view.createdByUserId,
    created_at: view.createdAt,
    updated_at: view.updatedAt,
  };
}

/** The columns an update writes. */
export function savedViewPatchToRow(
  fields: Parameters<SavedViewRepository["update"]>[1],
): Updateable<SavedViewColumns> {
  return {
    name: fields.name,
    layout: fields.layout,
    state_json: JSON.stringify(fields.state),
    owner_user_id: fields.ownerUserId,
    position: fields.position,
    updated_at: fields.updatedAt,
  };
}
