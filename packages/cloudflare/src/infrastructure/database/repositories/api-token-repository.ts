import type { WorkspaceRole } from "@projectflare/core/domain/access";
import type { ApiToken } from "@projectflare/core/domain/api-token";
import { createSecretToken, sha256Hex } from "@projectflare/core/domain/security";
import type { ApiTokenRepository, ApiTokenUseCasePorts } from "@projectflare/core/ports/api-tokens";
import { database } from "../database";
import type { Env } from "../../cloudflare/env";
import { systemClock } from "../../clock";
import {
  apiTokenColumns as columns,
  apiTokenFromRow,
  type ApiTokenRow,
  apiTokenToRow,
  tokenProjectRoleFromRow,
} from "./api-token-mapper";

function fromRow(row: ApiTokenRow | null | undefined): ApiToken | null {
  return row ? apiTokenFromRow(row) : null;
}

export function createD1ApiTokenRepository(env: Env): ApiTokenRepository {
  const db = () => database(env).db;
  return {
    create: async (token) => {
      await db().insertInto("api_tokens").values(apiTokenToRow(token)).execute();
    },
    listByWorkspace: async (workspaceId, userId) => {
      let query = db().selectFrom("api_tokens").select(columns).where("workspace_id", "=", workspaceId);
      if (userId !== null && userId !== undefined) query = query.where("user_id", "=", userId);
      const rows = (await query.orderBy("created_at", "desc").orderBy("id", "desc").execute()) as ApiTokenRow[];
      return rows.map((row) => fromRow(row) as ApiToken);
    },
    findById: async (id) => {
      return fromRow(
        (await db().selectFrom("api_tokens").select(columns).where("id", "=", id).executeTakeFirst()) as
          | ApiTokenRow
          | undefined,
      );
    },
    findByHash: async (hash) => {
      return fromRow(
        (await db().selectFrom("api_tokens").select(columns).where("token_hash", "=", hash).executeTakeFirst()) as
          | ApiTokenRow
          | undefined,
      );
    },
    revoke: async (id, at) => {
      await db()
        .updateTable("api_tokens")
        .set({ revoked_at: at })
        .where("id", "=", id)
        .where("revoked_at", "is", null)
        .execute();
    },
    touch: async (id, at) => {
      // Written at most once an hour: the threshold is an hour before `at`, in the same (ISO) format as `at`.
      const time = Date.parse(at);
      const threshold = Number.isNaN(time) ? at : new Date(time - 60 * 60 * 1000).toISOString();
      await db()
        .updateTable("api_tokens")
        .set({ last_used_at: at })
        .where("id", "=", id)
        .where((eb) => eb.or([eb("last_used_at", "is", null), eb("last_used_at", "<", threshold)]))
        .execute();
    },
  };
}

export function createApiTokenUseCasePorts(env: Env): ApiTokenUseCasePorts {
  const workspaceRole = async (workspaceId: string, userId: string) => {
    const row = await database(env)
      .db.selectFrom("workspace_members")
      .select("role")
      .where("workspace_id", "=", workspaceId)
      .where("user_id", "=", userId)
      .executeTakeFirst();
    return (row?.role as WorkspaceRole | undefined) ?? null;
  };
  return {
    ids: { create: () => `tok_${crypto.randomUUID()}` },
    clock: systemClock,
    secrets: { create: () => createSecretToken("apiToken"), hash: sha256Hex },
    tokens: createD1ApiTokenRepository(env),
    access: {
      workspaceRole,
      projectRoles: async (workspaceId, userId) => {
        const rows = await database(env)
          .db.selectFrom("projects as p")
          .leftJoin("project_members as pm", (join) =>
            join.onRef("pm.project_id", "=", "p.id").on("pm.user_id", "=", userId),
          )
          .select(["p.id as project_id", "pm.role"])
          .where("p.workspace_id", "=", workspaceId)
          .execute();
        return rows.map(tokenProjectRoleFromRow);
      },
    },
  };
}
