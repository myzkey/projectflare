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
  leaveWorkspaceUseCase,
  resendInvitationUseCase,
  revokeInvitationUseCase,
  setProjectMemberUseCase,
  updateWorkspaceUseCase,
  getWorkspaceMemberUseCase,
} from "@projectflare/core/application/usecases/manage-members";
import { createMemberUseCasePorts } from "../../infrastructure/adapters";
import type { RouteContext, RouteHandlers } from "./api-route";
import { json } from "./responses";
import { presentProjectMembers } from "../project-presenter";
import {
  presentAcceptedInvitation,
  presentInvitationPreview,
  presentInvitationResult,
  presentInvitations,
  presentMemberProfile,
  presentWorkspace,
  presentWorkspaceMember,
  presentWorkspaceMembers,
} from "../workspace-presenter";
import { readJsonObject } from "./request-body";

type Body = Record<string, unknown>;

/** The use cases' ports, the caller as actor, and the app's address for invitation links. */
function members({ request, env, access }: RouteContext) {
  return {
    ports: createMemberUseCasePorts(env),
    actor: { id: access.user.id, name: access.user.name },
    baseUrl: new URL(request.url).origin,
    body: () => readJsonObject<Body>(request),
  };
}

/**
 * Organization settings, members, invitations and project members.
 * `authorizeApiRoute` has already checked who may call each route.
 */
export const memberRoutes = {
  "GET /api/workspaces/:workspaceId": async (context) => {
    const workspace = await members(context).ports.members.findWorkspace(context.params.workspaceId);
    return json(workspace ? presentWorkspace(workspace) : null);
  },
  "PATCH /api/workspaces/:workspaceId": async (context) => {
    const { ports, actor, body } = members(context);
    const input = await body();
    return json(
      presentWorkspace(await updateWorkspaceUseCase(context.params.workspaceId, { name: input.name }, actor, ports)),
    );
  },
  "GET /api/workspaces/:workspaceId/members": async (context) => {
    const { ports, actor } = members(context);
    return json(presentWorkspaceMembers(await listWorkspaceMembersUseCase(context.params.workspaceId, actor, ports)));
  },
  "GET /api/workspaces/:workspaceId/members/:userId": async (context) => {
    const { ports, actor } = members(context);
    const { workspaceId, userId } = context.params;
    return json(presentMemberProfile(await getWorkspaceMemberUseCase(workspaceId, userId, actor, ports)));
  },
  "PATCH /api/workspaces/:workspaceId/members/:userId": async (context) => {
    const { ports, actor, body } = members(context);
    const { workspaceId, userId } = context.params;
    return json(
      presentWorkspaceMember(await changeWorkspaceRoleUseCase(workspaceId, userId, (await body()).role, actor, ports)),
    );
  },
  "DELETE /api/workspaces/:workspaceId/members/:userId": async (context) => {
    const { ports, actor } = members(context);
    await removeWorkspaceMemberUseCase(context.params.workspaceId, context.params.userId, actor, ports);
    return new Response(null, { status: 204 });
  },
  "POST /api/workspaces/:workspaceId/leave": async (context) => {
    const { ports, actor } = members(context);
    await leaveWorkspaceUseCase(context.params.workspaceId, actor, ports);
    return new Response(null, { status: 204 });
  },
  "GET /api/workspaces/:workspaceId/invitations": async (context) => {
    const { ports, actor } = members(context);
    return json(presentInvitations(await listInvitationsUseCase(context.params.workspaceId, actor, ports)));
  },
  "POST /api/workspaces/:workspaceId/invitations": async (context) => {
    const { ports, actor, baseUrl, body } = members(context);
    const input = await body();
    const result = await inviteMemberUseCase(
      context.params.workspaceId,
      {
        email: input.email,
        role: input.role,
        projectId: input.projectId,
        projectRole: input.projectRole,
      },
      actor,
      { baseUrl },
      ports,
    );
    return json(presentInvitationResult(result), result.status === "invited" ? 201 : 200);
  },
  "POST /api/invitations/:invitationId/resend": async (context) => {
    const { ports, actor, baseUrl } = members(context);
    const manager = { ...actor, token: context.access.token };
    return json(
      presentInvitationResult(await resendInvitationUseCase(context.params.invitationId, manager, { baseUrl }, ports)),
    );
  },
  "DELETE /api/invitations/:invitationId": async (context) => {
    const { ports, actor } = members(context);
    await revokeInvitationUseCase(context.params.invitationId, { ...actor, token: context.access.token }, ports);
    return new Response(null, { status: 204 });
  },
  "GET /api/invite/:token": async (context) => {
    const invitation = await previewInvitationUseCase(
      context.params.token,
      context.access.user,
      members(context).ports,
    );
    return json(presentInvitationPreview(invitation));
  },
  "POST /api/invite/:token/accept": async (context) => {
    const invitation = await acceptInvitationUseCase(context.params.token, context.access.user, members(context).ports);
    return json(presentAcceptedInvitation(invitation));
  },
  "GET /api/projects/:projectId/members": async (context) =>
    json(presentProjectMembers(await listProjectMembersUseCase(context.params.projectId, members(context).ports))),
  "POST /api/projects/:projectId/members": async (context) => {
    const { ports, body } = members(context);
    const input = await body();
    return json(
      presentProjectMembers(await setProjectMemberUseCase(context.params.projectId, input.userId, input.role, ports)),
      201,
    );
  },
  "PATCH /api/projects/:projectId/members/:userId": async (context) => {
    const { ports, body } = members(context);
    const { projectId, userId } = context.params;
    return json(presentProjectMembers(await setProjectMemberUseCase(projectId, userId, (await body()).role, ports)));
  },
  "DELETE /api/projects/:projectId/members/:userId": async (context) => {
    const { projectId, userId } = context.params;
    return json(presentProjectMembers(await removeProjectMemberUseCase(projectId, userId, members(context).ports)));
  },
} satisfies RouteHandlers;
