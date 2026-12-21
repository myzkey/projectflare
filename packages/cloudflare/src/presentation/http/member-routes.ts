import {
  acceptInvitationUseCase,
  changeWorkspaceRoleUseCase,
  inviteMemberUseCase,
  listInvitationsUseCase,
  listProjectMembersUseCase,
  listWorkspaceMembersUseCase,
  previewInvitationUseCase,
  removeProjectMemberUseCase,
  removeWorkspaceMemberUseCase,
  resendInvitationUseCase,
  revokeInvitationUseCase,
  setProjectMemberUseCase,
  updateWorkspaceUseCase,
  getWorkspaceMemberUseCase,
} from "../../../../core/src/application/usecases/manage-members";
import { createMemberUseCasePorts } from "../../infrastructure/database/repositories/member-repository";
import type { Env } from "../../infrastructure/cloudflare/env";
import type { RequestAccess } from "./access-control";
import { json } from "./responses";

type Body = Record<string, unknown>;

/**
 * Organization settings, members, invitations and project members.
 * Returns null for other paths. `authorizeApiRoute` has already checked who may call each route.
 */
export async function routeMembers(
  request: Request,
  env: Env,
  path: string,
  access: RequestAccess,
): Promise<Response | null> {
  const method = request.method;
  const ports = createMemberUseCasePorts(env);
  const actor = { id: access.user.id, name: access.user.name };
  const baseUrl = new URL(request.url).origin;
  const body = () => request.json<Body>();
  const part = path.split("/").map(decodeURIComponent);
  const is = (pattern: RegExp) => pattern.test(path);

  if (is(/^\/api\/workspaces\/([^/]+)$/)) {
    if (method === "GET") return json(await ports.members.findWorkspace(part[3]));
    if (method === "PATCH") {
      const input = await body();
      return json(await updateWorkspaceUseCase(part[3], { name: text(input.name) }, actor, ports));
    }
  }
  if (is(/^\/api\/workspaces\/([^/]+)\/members$/) && method === "GET") {
    return json(await listWorkspaceMembersUseCase(part[3], actor, ports));
  }
  if (is(/^\/api\/workspaces\/([^/]+)\/members\/([^/]+)$/)) {
    if (method === "GET") return json(await getWorkspaceMemberUseCase(part[3], part[5], actor, ports));
    if (method === "PATCH")
      return json(await changeWorkspaceRoleUseCase(part[3], part[5], (await body()).role, actor, ports));
    if (method === "DELETE") {
      await removeWorkspaceMemberUseCase(part[3], part[5], actor, ports);
      return new Response(null, { status: 204 });
    }
  }
  if (is(/^\/api\/workspaces\/([^/]+)\/invitations$/)) {
    if (method === "GET") return json(await listInvitationsUseCase(part[3], actor, ports));
    if (method === "POST") {
      const input = await body();
      const result = await inviteMemberUseCase(
        part[3],
        {
          email: text(input.email),
          role: input.role,
          projectId: text(input.projectId),
          projectRole: input.projectRole,
        },
        actor,
        { baseUrl },
        ports,
      );
      return json(result, result.status === "invited" ? 201 : 200);
    }
  }
  if (is(/^\/api\/invitations\/([^/]+)\/resend$/) && method === "POST") {
    return json(await resendInvitationUseCase(part[3], actor, { baseUrl }, ports));
  }
  if (is(/^\/api\/invitations\/([^/]+)$/) && method === "DELETE") {
    await revokeInvitationUseCase(part[3], actor, ports);
    return new Response(null, { status: 204 });
  }
  if (is(/^\/api\/invite\/([^/]+)$/) && method === "GET") {
    const invitation = await previewInvitationUseCase(part[3], access.user, ports);
    return json({
      workspace_name: invitation.workspace_name,
      project_name: invitation.project_name,
      email: invitation.email,
      role: invitation.role,
      project_role: invitation.project_role,
      invited_by_name: invitation.invited_by_name,
      expires_at: invitation.expires_at,
      project_id: invitation.joined ? invitation.project_id : null,
      joined: invitation.joined,
    });
  }
  if (is(/^\/api\/invite\/([^/]+)\/accept$/) && method === "POST") {
    const invitation = await acceptInvitationUseCase(part[3], access.user, ports);
    return json({ workspace_id: invitation.workspace_id, project_id: invitation.project_id });
  }
  if (is(/^\/api\/projects\/([^/]+)\/members$/)) {
    if (method === "GET") return json(await listProjectMembersUseCase(part[3], ports));
    if (method === "POST") {
      const input = await body();
      return json(await setProjectMemberUseCase(part[3], String(input.userId ?? ""), input.role, ports), 201);
    }
  }
  if (is(/^\/api\/projects\/([^/]+)\/members\/([^/]+)$/)) {
    if (method === "PATCH") return json(await setProjectMemberUseCase(part[3], part[5], (await body()).role, ports));
    if (method === "DELETE") return json(await removeProjectMemberUseCase(part[3], part[5], ports));
  }
  return null;
}

function text(value: unknown) {
  return typeof value === "string" ? value : null;
}
