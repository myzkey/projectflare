import { beforeEach, describe, expect, it } from "vitest";
import {
  createWorkspaceUseCase,
  createProjectUseCase,
  updateProjectUseCase,
} from "../packages/core/src/application/usecases/manage-projects";
import {
  createProjectTaskUseCase,
  createTaskStatusUseCase,
  updateTaskStatusUseCase,
  updateTaskUseCase,
} from "../packages/core/src/application/usecases/manage-tasks";
import {
  createTaskCommentUseCase,
  createTaskDependencyUseCase,
} from "../packages/core/src/application/usecases/manage-task-collaboration";
import { createWikiPageUseCase, updateWikiPageUseCase } from "../packages/core/src/application/usecases/manage-wiki";
import {
  createMilestoneUseCase,
  updateMilestoneUseCase,
} from "../packages/core/src/application/usecases/manage-milestones";
import {
  createTaskCategoryUseCase,
  updateTaskCategoryUseCase,
} from "../packages/core/src/application/usecases/manage-task-categories";
import {
  createTaskTemplateUseCase,
  updateTaskTemplateUseCase,
} from "../packages/core/src/application/usecases/manage-task-templates";
import {
  createNotificationChannelUseCase,
  notifyProjectUseCase,
} from "../packages/core/src/application/usecases/manage-notifications";
import { saveAutomationRuleUseCase } from "../packages/core/src/application/usecases/task-history";
import type { Clock } from "../packages/core/src/ports/clock";
import { finishWebhookEvent, receiveWebhookEvent } from "../packages/core/src/domain/webhook";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createProjectUseCasePorts } from "../packages/cloudflare/src/infrastructure/database/repositories/project-repository";
import { createTaskUseCasePorts } from "../packages/cloudflare/src/infrastructure/database/repositories/task-repository";
import { createTaskCollaborationUseCasePorts } from "../packages/cloudflare/src/infrastructure/database/repositories/task-collaboration-repository";
import { createWikiUseCasePorts } from "../packages/cloudflare/src/infrastructure/database/repositories/wiki-repository";
import { createMilestoneUseCasePorts } from "../packages/cloudflare/src/infrastructure/database/repositories/milestone-repository";
import { createTaskCategoryUseCasePorts } from "../packages/cloudflare/src/infrastructure/database/repositories/task-category-repository";
import { createTaskTemplateUseCasePorts } from "../packages/cloudflare/src/infrastructure/database/repositories/task-template-ports";
import { createNotificationUseCasePorts } from "../packages/cloudflare/src/infrastructure/database/repositories/notification-repository";
import { createD1AutomationRuleRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-history-repository";
import { createWebhookEventRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/webhook-event-repository";
import { createD1AuditLog } from "../packages/cloudflare/src/infrastructure/database/repositories/audit-log-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

/** A clock that says what the test tells it: every stored time must be one of its readings. */
function fakeClock(at: string): Clock & { set(next: string): void } {
  let current = at;
  return { now: () => current, set: (next) => void (current = next) };
}

// Far from the test's real time, so a value the database or the adapter made up would not match.
const created = "2031-02-03T04:05:06.789Z";
const changed = "2032-03-04T05:06:07.891Z";
// How the columns that used to come from CURRENT_TIMESTAMP keep a time (UTC, to the second), on both databases.
const stored = (iso: string) => iso.slice(0, 19).replace("T", " ");

describe.each(testDialects)("business times come from the use case's clock on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;
  let clock: ReturnType<typeof fakeClock>;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    clock = fakeClock(created);
    await db.exec(`INSERT INTO users (id, email, name) VALUES ('usr_clock', 'clock@example.com', 'Clock');`);
  });

  async function newProject() {
    const ports = { ...createProjectUseCasePorts(env), clock };
    const workspace = await createWorkspaceUseCase({ name: "Timed", ownerUserId: "usr_clock" }, ports);
    const project = await createProjectUseCase(
      { workspaceId: workspace.id, ownerUserId: "usr_clock", name: "Timed", slug: "timed" },
      ports,
    );
    return { workspace, project, ports };
  }

  it("organizations, projects, their members and starting statuses", async () => {
    const { workspace, project, ports } = await newProject();
    expect(await db.get("SELECT created_at, updated_at FROM workspaces WHERE id = ?", workspace.id)).toEqual({
      created_at: stored(created),
      updated_at: stored(created),
    });
    expect(
      await db.get(
        "SELECT created_at FROM workspace_members WHERE workspace_id = ? AND user_id = 'usr_clock'",
        workspace.id,
      ),
    ).toEqual({ created_at: stored(created) });
    expect(await db.get("SELECT created_at, updated_at FROM projects WHERE id = ?", project.id)).toEqual({
      created_at: stored(created),
      updated_at: stored(created),
    });
    expect(await db.get("SELECT created_at FROM project_members WHERE project_id = ?", project.id)).toEqual({
      created_at: stored(created),
    });
    const statuses = await db.all("SELECT created_at, updated_at FROM task_statuses WHERE project_id = ?", project.id);
    expect(statuses.length).toBeGreaterThan(0);
    for (const status of statuses) expect(status).toEqual({ created_at: stored(created), updated_at: stored(created) });

    clock.set(changed);
    await updateProjectUseCase(project.id, { name: "Retimed" }, ports);
    expect(await db.get("SELECT created_at, updated_at FROM projects WHERE id = ?", project.id)).toEqual({
      created_at: stored(created),
      updated_at: stored(changed),
    });
  });

  it("tasks, their statuses, completion and history", async () => {
    const { project } = await newProject();
    const ports = { ...createTaskUseCasePorts(env), clock };
    const task = await createProjectTaskUseCase({ projectId: project.id, title: "Timed" }, ports);
    expect(await db.get("SELECT created_at, updated_at FROM tasks WHERE id = ?", task.id)).toEqual({
      created_at: stored(created),
      updated_at: stored(created),
    });
    expect(await db.get("SELECT occurred_at FROM task_events WHERE task_id = ?", task.id)).toEqual({
      occurred_at: created,
    });

    clock.set(changed);
    await updateTaskUseCase(task.id, { status: "done" }, ports);
    // completed_at keeps the format it has always had (the clock's ISO time); updated_at its own.
    expect(await db.get("SELECT created_at, updated_at, completed_at FROM tasks WHERE id = ?", task.id)).toEqual({
      created_at: stored(created),
      updated_at: stored(changed),
      completed_at: changed,
    });

    clock.set(created);
    const status = await createTaskStatusUseCase({ projectId: project.id, name: "Blocked" }, ports);
    clock.set(changed);
    await updateTaskStatusUseCase({ projectId: project.id, statusId: status.id, name: "Waiting" }, ports);
    expect(await db.get("SELECT created_at, updated_at FROM task_statuses WHERE id = ?", status.id)).toEqual({
      created_at: stored(created),
      updated_at: stored(changed),
    });
  });

  it("comments and dependencies", async () => {
    const { project } = await newProject();
    const tasks = { ...createTaskUseCasePorts(env), clock };
    const first = await createProjectTaskUseCase({ projectId: project.id, title: "First" }, tasks);
    const second = await createProjectTaskUseCase({ projectId: project.id, title: "Second" }, tasks);
    const ports = { ...createTaskCollaborationUseCasePorts(env), clock };
    const { comment } = await createTaskCommentUseCase(
      { taskId: first.id, authorUserId: "usr_clock", authorName: "Clock", body: "Hello" },
      ports,
    );
    expect(await db.get("SELECT created_at, updated_at FROM task_comments WHERE id = ?", comment.id)).toEqual({
      created_at: stored(created),
      updated_at: stored(created),
    });
    await createTaskDependencyUseCase({ taskId: second.id, dependsOnTaskId: first.id }, ports);
    expect(await db.get("SELECT created_at FROM task_dependencies WHERE task_id = ?", second.id)).toEqual({
      created_at: stored(created),
    });
  });

  it("wiki pages and their revisions", async () => {
    const { project } = await newProject();
    const ports = { ...createWikiUseCasePorts(env), clock };
    const page = await createWikiPageUseCase(
      { projectId: project.id, authorUserId: "usr_clock", title: "Timed", bodyMarkdown: "one" },
      ports,
    );
    clock.set(changed);
    await updateWikiPageUseCase(page.id, { authorUserId: "usr_clock", bodyMarkdown: "two" }, ports);
    expect(await db.get("SELECT created_at, updated_at FROM wiki_pages WHERE id = ?", page.id)).toEqual({
      created_at: stored(created),
      updated_at: stored(changed),
    });
    expect(
      await db.all(
        "SELECT revision_number, created_at FROM wiki_revisions WHERE wiki_page_id = ? ORDER BY revision_number",
        page.id,
      ),
    ).toEqual([
      { revision_number: 1, created_at: stored(created) },
      { revision_number: 2, created_at: stored(changed) },
    ]);
  });

  it("milestones, categories and templates", async () => {
    const { project } = await newProject();
    const milestones = { ...createMilestoneUseCasePorts(env), clock };
    const categories = { ...createTaskCategoryUseCasePorts(env), clock };
    const templates = { ...createTaskTemplateUseCasePorts(env), clock };
    const milestone = await createMilestoneUseCase({ projectId: project.id, name: "Beta" }, milestones);
    const category = await createTaskCategoryUseCase({ projectId: project.id, name: "Design" }, categories);
    const template = await createTaskTemplateUseCase(
      { projectId: project.id, userId: "usr_clock", name: "Bug", title: "Bug" },
      templates,
    );
    clock.set(changed);
    await updateMilestoneUseCase({ projectId: project.id, milestoneId: milestone.id, name: "GA" }, milestones);
    await updateTaskCategoryUseCase({ projectId: project.id, categoryId: category.id, name: "UX" }, categories);
    await updateTaskTemplateUseCase({ projectId: project.id, templateId: template.id, name: "Defect" }, templates);
    const times = { created_at: stored(created), updated_at: stored(changed) };
    expect(await db.get("SELECT created_at, updated_at FROM task_milestones WHERE id = ?", milestone.id)).toEqual(
      times,
    );
    expect(await db.get("SELECT created_at, updated_at FROM task_categories WHERE id = ?", category.id)).toEqual(times);
    // Templates have always kept the clock's ISO time.
    expect(await db.get("SELECT created_at, updated_at FROM task_templates WHERE id = ?", template.id)).toEqual({
      created_at: created,
      updated_at: changed,
    });
  });

  it("notifications, channels and automation rules", async () => {
    const { project } = await newProject();
    const notifications = { ...createNotificationUseCasePorts(env), clock };
    const channel = await createNotificationChannelUseCase(
      { projectId: project.id, name: "Hook", channelType: "webhook", targetUrl: "https://hooks.example.com/x" },
      notifications,
    );
    expect(await db.get("SELECT created_at, updated_at FROM notification_channels WHERE id = ?", channel.id)).toEqual({
      created_at: stored(created),
      updated_at: stored(created),
    });
    await db.exec(`DELETE FROM notification_channels`);
    const notification = await notifyProjectUseCase(
      project.id,
      { title: "Timed", body: "Body", source: "test" },
      notifications,
    );
    expect(await db.get("SELECT created_at FROM notifications WHERE id = ?", notification.id)).toEqual({
      created_at: stored(created),
    });

    const rules = { rules: createD1AutomationRuleRepository(env), ids: { create: () => crypto.randomUUID() }, clock };
    const body = {
      name: "Due in a week",
      enabled: true,
      trigger: { type: "task.created" },
      conditions: [],
      actions: [{ type: "set_due", inDays: 7 }],
    };
    const rule = await saveAutomationRuleUseCase(
      { projectId: project.id, ruleId: null, userId: "usr_clock", body },
      rules,
    );
    clock.set(changed);
    await saveAutomationRuleUseCase(
      { projectId: project.id, ruleId: rule.id, userId: "usr_clock", body: { ...body, name: "Renamed" } },
      rules,
    );
    expect(await db.get("SELECT created_at, updated_at FROM automation_rules WHERE id = ?", rule.id)).toEqual({
      created_at: stored(created),
      updated_at: stored(changed),
    });
  });

  it("webhook events and audit entries, from the clock their adapter is given", async () => {
    const { workspace, project } = await newProject();
    const events = createWebhookEventRepository(env);
    const { event } = await events.insertOnce(
      receiveWebhookEvent(
        {
          id: "evt_clock",
          source: "github",
          scope: "",
          externalId: "delivery-1",
          projectId: project.id,
          endpointId: null,
          eventType: "issues",
          payload: "{}",
        },
        clock.now(),
      ),
    );
    expect(event?.created_at).toBe(stored(created));
    clock.set(changed);
    await events.transition("evt_clock", finishWebhookEvent({ status: "processed" }, clock.now()));
    expect(await db.get("SELECT created_at, processed_at FROM webhook_events WHERE id = 'evt_clock'")).toEqual({
      created_at: stored(created),
      processed_at: stored(changed),
    });

    await createD1AuditLog(env, clock).record({
      workspaceId: workspace.id,
      actorUserId: "usr_clock",
      actorType: "user",
      source: "api",
      operationId: "op_clock",
      action: "test.clock",
      targetType: "project",
      outcome: "success",
    });
    expect(await db.get("SELECT created_at FROM audit_logs WHERE operation_id = 'op_clock'")).toEqual({
      created_at: stored(changed),
    });
  });
});
