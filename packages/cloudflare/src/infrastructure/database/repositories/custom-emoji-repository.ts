import type { CustomEmoji } from "@projectflare/core/domain/custom-emoji";
import type { CustomEmojiRepository, CustomEmojiUseCasePorts } from "@projectflare/core/ports/custom-emojis";
import { codeUnitOrder, database, sqlTimestamp } from "../database";
import type { Env } from "../../cloudflare/env";
import { systemClock } from "../../clock";
import { createR2AttachmentStorage } from "./attachment-repository";
import { createLimitPorts } from "./instance-settings-repository";

/** A row of custom_emojis, with its uploader's name when read with it: the one place that knows its columns. */
type CustomEmojiRow = {
  id: string;
  workspace_id: string;
  name: string;
  object_key: string;
  content_type: string;
  byte_size: number | string;
  created_by_user_id: string | null;
  created_by_name?: string | null;
  created_at: string;
};

function customEmojiFromRow(row: CustomEmojiRow): CustomEmoji {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    name: row.name,
    objectKey: row.object_key,
    contentType: row.content_type,
    byteSize: Number(row.byte_size),
    createdByUserId: row.created_by_user_id,
    ...(row.created_by_name === undefined ? {} : { createdByName: row.created_by_name }),
    createdAt: row.created_at,
  };
}

export function createCustomEmojiUseCasePorts(env: Env): CustomEmojiUseCasePorts {
  return {
    ids: { create: () => crypto.randomUUID() },
    clock: systemClock,
    emojis: createD1CustomEmojiRepository(env),
    storage: createR2AttachmentStorage(env),
    limits: createLimitPorts(env),
  };
}

export function createD1CustomEmojiRepository(env: Env): CustomEmojiRepository {
  const sql = () => database(env);
  const withUploader = () =>
    sql()
      .db.selectFrom("custom_emojis as e")
      .leftJoin("users as u", "u.id", "e.created_by_user_id")
      .selectAll("e")
      .select("u.name as created_by_name");
  return {
    list: async (workspaceId) => {
      const rows = await withUploader()
        .where("e.workspace_id", "=", workspaceId)
        .orderBy(codeUnitOrder(sql().dialect, "e.name"))
        .execute();
      return rows.map(customEmojiFromRow);
    },
    count: async (workspaceId) => {
      const row = await sql()
        .db.selectFrom("custom_emojis")
        .select((eb) => eb.fn.countAll<number>().as("n"))
        .where("workspace_id", "=", workspaceId)
        .executeTakeFirst();
      return Number(row?.n ?? 0);
    },
    findById: async (id) => {
      const row = await withUploader().where("e.id", "=", id).executeTakeFirst();
      return row ? customEmojiFromRow(row) : null;
    },
    create: async (emoji) => {
      const result = await sql()
        .db.insertInto("custom_emojis")
        .values({
          id: emoji.id,
          workspace_id: emoji.workspaceId,
          name: emoji.name,
          object_key: emoji.objectKey,
          content_type: emoji.contentType,
          byte_size: emoji.byteSize,
          created_by_user_id: emoji.createdByUserId,
          created_at: sqlTimestamp(emoji.createdAt),
        })
        .onConflict((oc) => oc.columns(["workspace_id", "name"]).doNothing())
        .executeTakeFirst();
      return Number(result.numInsertedOrUpdatedRows ?? 0) === 1;
    },
    delete: async (id) => {
      await sql().db.deleteFrom("custom_emojis").where("id", "=", id).execute();
    },
  };
}
