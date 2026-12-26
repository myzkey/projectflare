import type { TaskEvent } from "../../domain/task-history";
import type { TaskFollowUpPorts } from "../../ports/task-flow";
import { notifyTaskAssignedUseCase } from "./manage-inbox";
import { notifyProjectUseCase } from "./manage-notifications";
import { dispatchPluginHookUseCase } from "./manage-plugins";
import { evaluateAutomationsUseCase } from "./run-automations";

/**
 * The work that follows a saved task change, in this order: the project notification, the new assignee's inbox,
 * the plugin hook, then automations. `id` names the change's record of this work: the notifications carry ids made
 * from it, so an attempt after a failure does not repeat them; automations are kept once per trigger by their runs.
 */
export async function runTaskFollowUpsUseCase(
  input: { id: string; projectId: string; taskId: string; events: TaskEvent[] },
  ports: TaskFollowUpPorts,
): Promise<void> {
  const { id, projectId, taskId, events } = input;
  const task = await ports.automation.flow.tasks.findById(taskId);
  if (!task) return;
  const created = events.find((event) => event.field === "created");
  const assigned = events.find((event) => event.field === "assignee_user_id");
  const actorUserId = (created ?? assigned ?? events[0])?.actor_user_id ?? null;

  if (created) {
    await notifyProjectUseCase(
      projectId,
      { title: "Task created", body: `${task.title} was created.`, source: task.source || "app" },
      ports.notifications,
      { id: `${id}_project` },
    );
  }
  const assigneeUserId = assigned ? (assigned.new_value as string | null) : created ? task.assignee_user_id : null;
  const assignedId = `${id}_assigned`;
  // Told once, unless they assigned it themselves.
  if (assigneeUserId && !(await ports.inbox.exists(assignedId))) {
    await notifyTaskAssignedUseCase(
      { taskId, assigneeUserId, actorUserId },
      { ...ports.inbox, ids: { create: () => assignedId } },
    );
  }
  if (created) {
    const workspaceId = await ports.plugins.workspaceOfProject(projectId);
    if (workspaceId) {
      await dispatchPluginHookUseCase(
        { name: "task:created", workspaceId, projectId, taskId, title: task.title, source: task.source },
        ports.plugins,
      );
    }
  }
  // Whether any rule is on is decided here, not when the change is written.
  if (await ports.automation.automations.hasEnabledRules(projectId)) {
    await evaluateAutomationsUseCase(
      { type: "automation.evaluate", projectId, taskId, trigger: { kind: "events", events } },
      ports.automation,
    );
  }
}
