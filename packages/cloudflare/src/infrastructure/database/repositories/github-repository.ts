import type { GitHubRepository } from "@projectflare/core/domain/github";
import type { GitHubRepositoryStore, GitHubRepositoryUseCasePorts } from "@projectflare/core/ports/github-repositories";
import { database, hasDatabase, sqlNow } from "../database";
import type { Env } from "../../cloudflare/env";

export function createGitHubRepositoryUseCasePorts(env: Env): GitHubRepositoryUseCasePorts {
  return {
    ids: { create: () => crypto.randomUUID() },
    clock: { now: () => new Date().toISOString() },
    repositories: createD1GitHubRepositoryStore(env),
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
    upsertRepository: async (repository) => {
      if (!hasDatabase(env)) return;
      await db()
        .insertInto("github_repositories")
        .values({
          id: repository.id,
          github_integration_id: repository.github_integration_id,
          project_id: repository.project_id,
          owner: repository.owner,
          name: repository.name,
          repository_url: repository.repository_url,
        })
        .onConflict((oc) =>
          oc.columns(["github_integration_id", "owner", "name"]).doUpdateSet((eb) => ({
            project_id: eb.ref("excluded.project_id"),
            repository_url: eb.ref("excluded.repository_url"),
            updated_at: sqlNow(),
          })),
        )
        .execute();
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
    linkProjectRepository: async (workspaceId, projectId, repositoryUrl) => {
      if (!hasDatabase(env)) return;
      await db()
        .updateTable("projects")
        .set({ github_repository_url: repositoryUrl, updated_at: sqlNow() })
        .where("id", "=", projectId)
        .where("workspace_id", "=", workspaceId)
        .execute();
    },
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

/** The project that a repository's webhooks change, or null. */
export async function findProjectIdForGitHubRepository(env: Env, repositoryFullName: string): Promise<string | null> {
  const [owner, name] = repositoryFullName.split("/");
  if (!hasDatabase(env) || !owner || !name) return null;
  const row = await linkedRepositories(env, owner, name)
    .orderBy("r.updated_at", "desc")
    .orderBy("r.id", "desc")
    .limit(1)
    .executeTakeFirst();
  return row?.project_id ?? null;
}
