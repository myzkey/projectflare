export class ApplicationError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    /** Data the client needs to recover, e.g. the current revision on a conflict. Sent in the error body. */
    public readonly details?: Record<string, unknown>,
  ) {
    super(code);
  }
}

/**
 * 404 for something a request names that is not there, or that the caller may not know is there. One constructor
 * per code raised in more than one place, so a code keeps one spelling and one status.
 */
const notFoundError = (code: string) => () => new ApplicationError(code, 404);

/** No such route, or nothing the caller can reach at it. */
export const notFound = notFoundError("not_found");
export const taskNotFound = notFoundError("task_not_found");
export const projectNotFound = notFoundError("project_not_found");
export const workspaceNotFound = notFoundError("workspace_not_found");
export const wikiPageNotFound = notFoundError("wiki_page_not_found");
export const memberNotFound = notFoundError("member_not_found");
export const pluginNotFound = notFoundError("plugin_not_found");
export const invitationNotFound = notFoundError("invitation_not_found");
export const wikiRevisionNotFound = notFoundError("wiki_revision_not_found");
export const webhookEndpointNotFound = notFoundError("webhook_endpoint_not_found");
export const customEmojiNotFound = notFoundError("custom_emoji_not_found");
export const commentNotFound = notFoundError("comment_not_found");
export const automationRuleNotFound = notFoundError("automation_rule_not_found");
export const aiSessionNotFound = notFoundError("ai_session_not_found");

/**
 * 400: a task a request body names (the ids of a bulk change) is missing, or not the project's. The code of
 * `taskNotFound`, whose 404 is for the task the URL names.
 */
export const namedTaskNotFound = () => new ApplicationError("task_not_found", 400);

/** 400: the parent a task body names is not in the project, the same status as any other id a body refers to. */
export const parentTaskNotFound = () => new ApplicationError("parent_task_not_found", 400);
