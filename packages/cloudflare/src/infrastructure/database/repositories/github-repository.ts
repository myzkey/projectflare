import type { GitHubRepository } from "@projectflare/core/domain/github";
import { deriveGitHubWebhookSecret, randomHex } from "@projectflare/core/domain/security";
import type { GitHubRepositoryStore, GitHubRepositoryUseCasePorts } from "@projectflare/core/ports/github-repositories";
import type { GitHubDeliveryPorts } from "@projectflare/core/ports/webhook-events";
import { sql as sqlQuery } from "kysely";
import { database, hasDatabase, sqlTimestamp } from "../database";
import type { Env } from "../../cloudflare/env";
import { systemClock } from "../../clock";

export function createGitHubRepositoryUseCasePorts(env: Env): GitHubRepositoryUseCasePorts {
  return {
    ids: { create: () => crypto.randomUUID() },
    clock: systemClock,
    repositories: createD1GitHubRepositoryStore(env),
    webhookSecrets: {
      createNonce: () => randomHex(16),
      derive: async (integrationId, nonce) =>
        env.GITHUB_WEBHOOK_SECRET ? deriveGitHubWebhookSecret(env.GITHUB_WEBHOOK_SECRET, integrationId, nonce) : null,
    },
  };
}

export function createD1GitHubRepositoryStore(env: Env): GitHubRepositoryStore {
  const db = () => database(env).db;
  return {
    listRepositories: async (workspaceId) => {
      if (!hasDatabase(env)) return [];
      return (await db()
        .selectFrom("github_repositories as r")
        .innerJoin("github_integrations as i", "i.id", "r.github_integration_id")
        .selectAll("r")
        .where("i.workspace_id", "=", workspaceId)
        .orderBy("r.updated_at", "desc")
        .orderBy("r.id", "desc")
        .execute()) as GitHubRepository[];
    },
    ensureIntegration: async (workspaceId) => {
      if (!hasDatabase(env)) return "github_integration_demo";
      const existing = await db()
        .selectFrom("github_integrations")
        .select("id")
        .where("workspace_id", "=", workspaceId)
        .limit(1)
        .executeTakeFirst();
      if (existing) return existing.id;

      const id = crypto.randomUUID();
      await db().insertInto("github_integrations").values({ id, workspace_id: workspaceId }).execute();
      return id;
    },
    upsertRepository: async (repository, workspaceId) => {
      if (!hasDatabase(env)) return true;
      const { db, dialect, batch } = database(env);
      const owner = repository.owner.toLowerCase();
      const name = repository.name.toLowerCase();
      // Every organization's record of the repository (GitHub names ignore case), and those linked to a project of
      // the organization that holds them.
      const records = sqlQuery`SELECT 1 FROM github_repositories r
        JOIN github_integrations i ON i.id = r.github_integration_id
        WHERE lower(r.owner) = ${owner} AND lower(r.name) = ${name}`;
      const links = sqlQuery`SELECT 1 FROM github_repositories r
        JOIN github_integrations i ON i.id = r.github_integration_id
        JOIN projects p ON p.id = r.project_id AND p.workspace_id = i.workspace_id
        WHERE lower(r.owner) = ${owner} AND lower(r.name) = ${name}`;
      // Written only if no other organization has it, or (older data) this one has it too and does not link it to a
      // project while another does: checked by the write itself, so a link made a moment ago elsewhere counts.
      const notLinkedElsewhere = repository.project_id
        ? sqlQuery`AND NOT EXISTS (${links} AND i.workspace_id <> ${workspaceId})`
        : sqlQuery``;
      const createdAt = sqlTimestamp(repository.created_at);
      const updatedAt = sqlTimestamp(repository.updated_at);
      const insert = sqlQuery`INSERT INTO github_repositories
          (id, github_integration_id, project_id, owner, name, repository_url, created_at, updated_at)
        SELECT CAST(${repository.id} AS TEXT), CAST(${repository.github_integration_id} AS TEXT),
          CAST(${repository.project_id} AS TEXT), CAST(${repository.owner} AS TEXT),
          CAST(${repository.name} AS TEXT), CAST(${repository.repository_url} AS TEXT),
          CAST(${createdAt} AS TEXT), CAST(${updatedAt} AS TEXT)
        WHERE NOT EXISTS (${records} AND i.workspace_id <> ${workspaceId})
          OR (EXISTS (${records} AND i.workspace_id = ${workspaceId}) ${notLinkedElsewhere})
        ON CONFLICT (github_integration_id, owner, name) DO UPDATE SET
          project_id = excluded.project_id, repository_url = excluded.repository_url, updated_at = ${updatedAt}`;
      // D1 runs one statement at a time. Postgres does not: two transactions could each miss the other's new row,
      // so they take turns on a lock for the repository's name first (released when the transaction ends).
      const results = await batch([
        ...(dialect === "postgres"
          ? [sqlQuery`SELECT pg_advisory_xact_lock(hashtext(${`github:${owner}/${name}`}))`.compile(db)]
          : []),
        insert.compile(db),
      ]);
      return Number(results.at(-1)?.numAffectedRows ?? 0) > 0;
    },
    projectInWorkspace: async (projectId, workspaceId) => {
      if (!hasDatabase(env)) return true;
      const row = await db()
        .selectFrom("projects")
        .select("id")
        .where("id", "=", projectId)
        .where("workspace_id", "=", workspaceId)
        .executeTakeFirst();
      return Boolean(row);
    },
    heldElsewhere: async (workspaceId, owner, name) => {
      if (!hasDatabase(env)) return null;
      if (
        await linkedRepositories(env, owner, name)
          .where("p.workspace_id", "!=", workspaceId)
          .limit(1)
          .executeTakeFirst()
      ) {
        return "linked";
      }
      const recorded = await recordedRepositories(env, owner, name)
        .where("i.workspace_id", "!=", workspaceId)
        .limit(1)
        .executeTakeFirst();
      return recorded ? "recorded" : null;
    },
    recordedHere: async (workspaceId, owner, name) => {
      if (!hasDatabase(env)) return false;
      const row = await recordedRepositories(env, owner, name)
        .where("i.workspace_id", "=", workspaceId)
        .limit(1)
        .executeTakeFirst();
      return Boolean(row);
    },
    deleteRepository: async (workspaceId, repositoryId) => {
      if (!hasDatabase(env)) return false;
      const row = await db()
        .selectFrom("github_repositories as r")
        .innerJoin("github_integrations as i", "i.id", "r.github_integration_id")
        .select("r.id")
        .where("r.id", "=", repositoryId)
        .where("i.workspace_id", "=", workspaceId)
        .executeTakeFirst();
      if (!row) return false;
      await db().deleteFrom("github_repositories").where("id", "=", row.id).execute();
      return true;
    },
    linkProjectRepository: async (workspaceId, projectId, repositoryUrl, now) => {
      if (!hasDatabase(env)) return;
      await db()
        .updateTable("projects")
        .set({ github_repository_url: repositoryUrl, updated_at: sqlTimestamp(now) })
        .where("id", "=", projectId)
        .where("workspace_id", "=", workspaceId)
        .execute();
    },
    findWebhook: async (workspaceId) => {
      if (!hasDatabase(env)) return null;
      const rows = await db()
        .selectFrom("github_integrations")
        .select(["id", "webhook_secret_nonce", "webhook_secret_created_at"])
        .where("workspace_id", "=", workspaceId)
        .orderBy("created_at")
        .orderBy("id")
        .execute();
      const row = rows.find((candidate) => candidate.webhook_secret_nonce) ?? rows[0];
      if (!row) return null;
      return { integrationId: row.id, nonce: row.webhook_secret_nonce, createdAt: row.webhook_secret_created_at };
    },
    saveWebhookNonce: async (integrationId, nonce, createdAt) => {
      if (!hasDatabase(env)) throw new Error("database_required");
      await db()
        .updateTable("github_integrations")
        .set({ webhook_secret_nonce: nonce, webhook_secret_created_at: createdAt, updated_at: sqlTimestamp(createdAt) })
        .where("id", "=", integrationId)
        .execute();
    },
  };
}

/** Where a GitHub delivery to an organization's own webhook URL goes, and the secret it must be signed with. */
export function createGitHubWebhookTargetRepository(env: Env) {
  return { find: (integrationId: string) => findGitHubWebhookTarget(env, integrationId) };
}

/** The project a GitHub delivery's repository is linked to (`GitHubDeliveryPorts.projects`). */
export function createGitHubLinkedProjectRepository(env: Env): GitHubDeliveryPorts["projects"] {
  return {
    findIdByRepositoryFullName: (repositoryFullName, workspaceId) =>
      findProjectIdForGitHubRepository(env, repositoryFullName, workspaceId),
  };
}

/**
 * The organization of an integration's own webhook URL and the secret its deliveries are signed with; null when the
 * integration does not exist or has no secret, or the installation has no GITHUB_WEBHOOK_SECRET to derive it from.
 */
export async function findGitHubWebhookTarget(
  env: Env,
  integrationId: string,
): Promise<{ workspaceId: string; secret: string } | null> {
  if (!hasDatabase(env) || !env.GITHUB_WEBHOOK_SECRET) return null;
  const row = await database(env)
    .db.selectFrom("github_integrations")
    .select(["workspace_id", "webhook_secret_nonce"])
    .where("id", "=", integrationId)
    .executeTakeFirst();
  if (!row?.webhook_secret_nonce) return null;
  return {
    workspaceId: row.workspace_id,
    secret: await deriveGitHubWebhookSecret(env.GITHUB_WEBHOOK_SECRET, integrationId, row.webhook_secret_nonce),
  };
}

/**
 * The projects a repository is linked to. Only links between an organization and its own project count: older
 * versions could store one to another organization's. GitHub names ignore case.
 */
function linkedRepositories(env: Env, owner: string, name: string) {
  return database(env)
    .db.selectFrom("github_repositories as r")
    .innerJoin("github_integrations as i", "i.id", "r.github_integration_id")
    .innerJoin("projects as p", (join) =>
      join.onRef("p.id", "=", "r.project_id").onRef("p.workspace_id", "=", "i.workspace_id"),
    )
    .select("r.project_id")
    .where((eb) => eb(eb.fn("lower", ["r.owner"]), "=", owner.toLowerCase()))
    .where((eb) => eb(eb.fn("lower", ["r.name"]), "=", name.toLowerCase()));
}

/** Every organization's record of a repository, with a project or not. GitHub names ignore case. */
function recordedRepositories(env: Env, owner: string, name: string) {
  return database(env)
    .db.selectFrom("github_repositories as r")
    .innerJoin("github_integrations as i", "i.id", "r.github_integration_id")
    .select("r.id")
    .where((eb) => eb(eb.fn("lower", ["r.owner"]), "=", owner.toLowerCase()))
    .where((eb) => eb(eb.fn("lower", ["r.name"]), "=", name.toLowerCase()));
}

/** The project that a repository's webhooks change, or null; in that organization only, when one is given. */
export async function findProjectIdForGitHubRepository(
  env: Env,
  repositoryFullName: string,
  workspaceId?: string | null,
): Promise<string | null> {
  const [owner, name] = repositoryFullName.split("/");
  if (!hasDatabase(env) || !owner || !name) return null;
  let query = linkedRepositories(env, owner, name);
  if (workspaceId) query = query.where("i.workspace_id", "=", workspaceId);
  const row = await query.orderBy("r.updated_at", "desc").orderBy("r.id", "desc").limit(1).executeTakeFirst();
  return row?.project_id ?? null;
}
