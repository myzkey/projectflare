import { hasProjectRole, isWorkspaceAdmin } from "@projectflare/core/domain/access";
import { useProjects, useSession } from "../api/project-queries";

export { hasProjectRole, isWorkspaceAdmin };

/**
 * What the signed-in user may do, to hide what the server would refuse.
 * Organization owners and admins manage everything; in a project, editors change content and admins manage it.
 */
export function usePermissions(projectId?: string | null) {
  const { workspace } = useSession();
  const { projects } = useProjects();
  const workspaceRole = workspace?.my_role ?? null;
  const projectRole = projects.find((project) => project.id === projectId)?.my_role ?? null;
  return {
    workspaceRole,
    projectRole,
    /** Manages the organization: settings, invitations, projects. */
    isWorkspaceAdmin: isWorkspaceAdmin(workspaceRole),
    /** Creates and edits tasks, comments and wiki pages in the project. */
    canEdit: hasProjectRole(projectRole, "editor"),
    /** Manages the project's members, statuses and integrations. */
    canManage: hasProjectRole(projectRole, "admin"),
  };
}
