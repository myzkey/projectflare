import type { AuditLog } from "@projectflare/core/ports/audit";
import type { Clock } from "@projectflare/core/ports/clock";
import { database, hasDatabase, sqlTimestamp } from "../database";
import type { Env } from "../../cloudflare/env";
import { systemClock } from "../../clock";

/**
 * Writes audit entries. A failed write is logged, never turned into a failed request.
 *
 * Every entry of the audit log goes through here, and none is written while the instance is read-only
 * (docs/limits.md): the row is inserted only if instance_settings does not say read_only at that moment, in the same
 * statement, so no cached state and no other isolate can let one through. When it happened is read from `clock` (the
 * real one by default), never from the database.
 */
export function createD1AuditLog(env: Env, clock: Clock = systemClock): AuditLog {
  return {
    record: async (entry) => {
      if (!hasDatabase(env)) return;
      try {
        const { db } = database(env);
        await db
          .insertInto("audit_logs")
          .columns([
            "id",
            "workspace_id",
            "project_id",
            "actor_user_id",
            "actor_type",
            "token_id",
            "source",
            "operation_id",
            "action",
            "target_type",
            "target_id",
            "tool_name",
            "outcome",
            "metadata_json",
            "created_at",
          ])
          .expression(
            db
              .selectNoFrom((eb) => [
                eb.val(crypto.randomUUID()).as("id"),
                eb.val(entry.workspaceId).as("workspace_id"),
                eb.val(entry.projectId ?? null).as("project_id"),
                eb.val(entry.actorUserId).as("actor_user_id"),
                eb.val(entry.actorType).as("actor_type"),
                eb.val(entry.tokenId ?? null).as("token_id"),
                eb.val(entry.source).as("source"),
                eb.val(entry.operationId).as("operation_id"),
                eb.val(entry.action).as("action"),
                eb.val(entry.targetType).as("target_type"),
                eb.val(entry.targetId ?? null).as("target_id"),
                eb.val(entry.toolName ?? null).as("tool_name"),
                eb.val(entry.outcome).as("outcome"),
                eb.val(entry.metadata ? JSON.stringify(entry.metadata) : null).as("metadata_json"),
                eb.val(sqlTimestamp(clock.now())).as("created_at"),
              ])
              .where((eb) =>
                eb.not(eb.exists(eb.selectFrom("instance_settings").select("id").where("state", "=", "read_only"))),
              ),
          )
          .execute();
      } catch (error) {
        console.error("audit log write failed", error);
      }
    },
  };
}
