/**
 * The rows most test files start from, written the way the application writes them (through its repositories), so a
 * schema change is made here once:
 *   await signIn(env);   // makes the organization ws_demo, owned by owner@example.com
 *   await seedProjects(db, { id: "prj_a", name: "A", slug: "a" });
 *   await seedMembers(db, { id: "usr_e", email: "editor@example.com", name: "Editor", projects: { prj_a: "editor" } });
 * The statements count as the application's in `db.statements`: clear it after seeding.
 */
import type { ProjectRole, WorkspaceRole } from "../../packages/core/src/domain/access";
import { createD1MemberRepository } from "../../packages/cloudflare/src/infrastructure/database/repositories/member-repository";
import { createD1ProjectRepository } from "../../packages/cloudflare/src/infrastructure/database/repositories/project-repository";
import type { TestDatabase } from "./databases";

/** The organization the first sign-in makes. */
export const demoWorkspaceId = "ws_demo";

export type SeedProject = { id: string; name: string; slug: string; key?: string; workspaceId?: string };

/** Projects with no members of their own and no task statuses. */
export async function seedProjects(db: TestDatabase, ...projects: SeedProject[]) {
  const repository = createD1ProjectRepository(db.env);
  const now = new Date().toISOString();
  for (const { workspaceId = demoWorkspaceId, key = null, ...project } of projects) {
    await repository.createProject(
      {
        ...project,
        workspaceId,
        key,
        description: null,
        status: "active",
        startsOn: null,
        dueOn: null,
        githubRepositoryUrl: null,
        createdAt: now,
        updatedAt: now,
      },
      [],
      [],
    );
  }
}

export type SeedMember = {
  id: string;
  email: string;
  name: string | null;
  /** Their role in the organization (default member). */
  workspaceRole?: WorkspaceRole;
  workspaceId?: string;
  /** Their role in each project they are a member of, by project id. */
  projects?: Record<string, ProjectRole>;
};

/**
 * People of the organization, as if each had signed in once and been given their roles. The user row is written by
 * SQL: the application gives a new user an id of its own, and tests need to know it.
 */
export async function seedMembers(db: TestDatabase, ...members: SeedMember[]) {
  const repository = createD1MemberRepository(db.env);
  for (const { id, email, name, workspaceRole = "member", workspaceId = demoWorkspaceId, projects = {} } of members) {
    const quoted = (value: string | null) => (value === null ? "NULL" : `'${value.replaceAll("'", "''")}'`);
    await db.exec(`INSERT INTO users (id, email, name) VALUES (${quoted(id)}, ${quoted(email)}, ${quoted(name)})`);
    await repository.addWorkspaceMember(workspaceId, id, workspaceRole);
    for (const [projectId, role] of Object.entries(projects)) await repository.setProjectRole(projectId, id, role);
  }
}
