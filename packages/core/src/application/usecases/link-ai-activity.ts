import { type AiActivity, type AiLinkedTask, type AiSession, requireLinkableInProject } from "../../domain/ai-activity";
import { ApplicationError } from "../../domain/errors";
import type { AiActivityLinkPorts } from "../../ports/ai-activity";

/** How many linked activities a task's page shows. */
const taskActivitiesLimit = 50;

type LinkInput = { projectId: string; activityId: string; taskId: string };

async function linkable(input: LinkInput, ports: AiActivityLinkPorts) {
  const [found, task] = await Promise.all([
    ports.links.findActivity(input.activityId),
    ports.links.findTask(input.taskId),
  ]);
  requireLinkableInProject(input.projectId, found?.projectId ?? null, task);
}

/**
 * Links an activity of a project to a task of the same project (#99), by hand. The caller has checked that the actor
 * edits the project (`aiActivity.link`). Linking twice is the same link (`linked: false`). Nothing else changes.
 */
export async function linkAiActivityTaskUseCase(
  input: LinkInput & { actorUserId: string },
  ports: AiActivityLinkPorts,
): Promise<{ linked: boolean }> {
  await linkable(input, ports);
  const linked = await ports.links.link({
    activityId: input.activityId,
    taskId: input.taskId,
    linkedByUserId: input.actorUserId,
    createdAt: ports.clock.now(),
  });
  return { linked };
}

/** Removes a link between an activity and a task of the project; 404 when there is none. */
export async function unlinkAiActivityTaskUseCase(input: LinkInput, ports: AiActivityLinkPorts): Promise<void> {
  await linkable(input, ports);
  if (!(await ports.links.unlink(input.activityId, input.taskId))) {
    throw new ApplicationError("ai_activity_link_not_found", 404);
  }
}

/** The tasks linked to each of a page of activities, by activity id. */
export async function linkedTasksUseCase(
  activityIds: readonly string[],
  ports: Pick<AiActivityLinkPorts, "links">,
): Promise<Map<string, AiLinkedTask[]>> {
  const byActivity = new Map<string, AiLinkedTask[]>();
  if (!activityIds.length) return byActivity;
  for (const { activityId, task } of await ports.links.tasksOf(activityIds)) {
    byActivity.set(activityId, [...(byActivity.get(activityId) ?? []), task]);
  }
  return byActivity;
}

/**
 * The activities linked to a task, for its page: the caller has checked that the actor reads the task (`task.read`).
 * Only those of the task's own project, which a link always is.
 */
export async function taskAiActivitiesUseCase(
  taskId: string,
  ports: Pick<AiActivityLinkPorts, "links">,
): Promise<{ activity: AiActivity; session: AiSession }[]> {
  return ports.links.activitiesOf(taskId, taskActivitiesLimit);
}
