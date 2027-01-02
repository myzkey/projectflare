import { isInstanceId, storedVersionReportResult } from "@projectflare/core/domain/version-report";
import type { VersionReportRepository } from "@projectflare/core/ports/version-report";
import type { Env } from "../../cloudflare/env";
import { database } from "../database";

const rowId = "default";

/** instance_version_report (migrations/0056_version_report.sql): one row, none until an admin chose. */
export function createVersionReportRepository(env: Env): VersionReportRepository {
  const db = () => database(env).db;
  return {
    async find() {
      const row = await db()
        .selectFrom("instance_version_report")
        .selectAll()
        .where("id", "=", rowId)
        .executeTakeFirst();
      if (!row) return null;
      return {
        // Only "on" is a yes: any other text is off.
        enabled: row.choice === "on",
        decidedAt: row.decided_at,
        // A row is never trusted as it is: an id the contract would refuse counts as none.
        instanceId: isInstanceId(row.instance_id) ? row.instance_id : null,
        nextSendAt: row.next_send_at,
        lastAttemptAt: row.last_attempt_at,
        lastResult: storedVersionReportResult(row.last_result),
        lastSentAt: row.last_sent_at,
        failures: row.failures,
      };
    },
    async saveChoice(input) {
      const choice = input.enabled ? "on" : "off";
      await db()
        .insertInto("instance_version_report")
        .values({
          id: rowId,
          choice,
          decided_at: input.decidedAt,
          instance_id: input.instanceId,
          instance_id_created_at: input.instanceId ? input.decidedAt : null,
          next_send_at: input.nextSendAt,
          failures: 0,
        })
        .onConflict((oc) =>
          oc.column("id").doUpdateSet((eb) => ({
            choice,
            decided_at: input.decidedAt,
            // The id that is already there stays, also when two admins say yes at once.
            instance_id: eb.fn.coalesce("instance_version_report.instance_id", eb.ref("excluded.instance_id")),
            instance_id_created_at: eb.fn.coalesce(
              "instance_version_report.instance_id_created_at",
              eb.ref("excluded.instance_id_created_at"),
            ),
            next_send_at: input.nextSendAt,
            failures: 0,
          })),
        )
        .execute();
    },
    async replaceInstanceId(instanceId, createdAt) {
      await db()
        .updateTable("instance_version_report")
        .set({ instance_id: instanceId, instance_id_created_at: createdAt })
        .where("id", "=", rowId)
        .where("instance_id", "is not", null)
        .execute();
    },
    async claim(seen, until) {
      const result = await db()
        .updateTable("instance_version_report")
        .set({ next_send_at: until })
        .where("id", "=", rowId)
        .where("choice", "=", "on")
        .where("next_send_at", seen === null ? "is" : "=", seen)
        .executeTakeFirst();
      return Number(result.numUpdatedRows) === 1;
    },
    async finish(claim, outcome) {
      await db()
        .updateTable("instance_version_report")
        .set({
          next_send_at: outcome.nextSendAt,
          last_attempt_at: outcome.attemptAt,
          last_result: outcome.result,
          failures: outcome.failures,
          ...(outcome.result === "sent" ? { last_sent_at: outcome.attemptAt } : {}),
        })
        .where("id", "=", rowId)
        .where("choice", "=", "on")
        .where("next_send_at", "=", claim)
        .execute();
    },
  };
}
