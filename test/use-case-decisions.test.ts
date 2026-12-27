import { describe, expect, it } from "vitest";
import { deleteMilestoneUseCase } from "../packages/core/src/application/usecases/manage-milestones";
import { deleteTaskCategoryUseCase } from "../packages/core/src/application/usecases/manage-task-categories";
import { deleteTaskTemplateUseCase } from "../packages/core/src/application/usecases/manage-task-templates";
import { deleteWebhookEndpointUseCase } from "../packages/core/src/application/usecases/manage-webhook-endpoints";
import { bulkTaskLimit, bulkUpdateTasksUseCase } from "../packages/core/src/application/usecases/task-flow";
import { parseTaskVersion } from "../packages/core/src/domain/task";
import { templateDeletedPauseReason } from "../packages/core/src/domain/recurrence";
import type { Milestone } from "../packages/core/src/domain/milestone";
import type { TaskCategory } from "../packages/core/src/domain/task-category";
import type { TaskTemplate } from "../packages/core/src/domain/task-template";
import type { WebhookEndpoint } from "../packages/core/src/domain/webhook";
import type { MilestoneUseCasePorts } from "../packages/core/src/ports/milestones";
import type { TaskCategoryUseCasePorts } from "../packages/core/src/ports/task-categories";
import type { TaskUpdateRequest } from "../packages/core/src/ports/task-flow";
import type { TaskTemplateUseCasePorts } from "../packages/core/src/ports/task-templates";
import type { WebhookEndpointUseCasePorts } from "../packages/core/src/ports/webhook-endpoints";

const now = "2026-12-27T00:00:00.000Z";
const ids = { create: () => "id_new" };
const clock = { now: () => now };

describe("deleting a task template", () => {
  function ports(templates: Pick<TaskTemplate, "id" | "projectId">[]) {
    const calls: string[] = [];
    const value: TaskTemplateUseCasePorts = {
      templates: {
        list: async (projectId) =>
          templates.filter((template) => template.projectId === projectId) as unknown as TaskTemplate[],
        create: async () => true,
        update: async () => {},
        delete: async (templateId) => void calls.push(`delete ${templateId}`),
        reorder: async () => {},
        categoryExists: async () => false,
      },
      recurrences: {
        pauseForTemplate: async (templateId, reason, at) => void calls.push(`pause ${templateId} ${reason} ${at}`),
      },
      ids,
      clock,
    };
    return { ports: value, calls };
  }

  it("pauses the template's recurrences with the reason template_deleted, then deletes it", async () => {
    const { ports: value, calls } = ports([{ id: "tpl_1", projectId: "prj_a" }]);
    await deleteTaskTemplateUseCase({ projectId: "prj_a", templateId: "tpl_1" }, value);
    expect(templateDeletedPauseReason).toBe("template_deleted");
    expect(calls).toEqual([`pause tpl_1 template_deleted ${now}`, "delete tpl_1"]);
  });

  it("pauses nothing for a template of another project", async () => {
    const { ports: value, calls } = ports([{ id: "tpl_1", projectId: "prj_b" }]);
    await expect(deleteTaskTemplateUseCase({ projectId: "prj_a", templateId: "tpl_1" }, value)).rejects.toMatchObject({
      code: "template_not_found",
      status: 404,
    });
    expect(calls).toEqual([]);
  });
});

describe("bulk task update", () => {
  /** Ports where nothing is stored: each change is echoed (the demo); or a store holding these tasks' projects. */
  function ports(owners: Record<string, string> | null) {
    const echoed: { taskId: string; request: TaskUpdateRequest }[] = [];
    const store = owners && {
      flow: {} as never,
      tasks: {
        findByIds: async (taskIds: string[]) =>
          taskIds.flatMap((id) => (owners[id] ? [{ id, projectId: owners[id] } as never] : [])),
        updateMany: async () => {
          throw new Error("nothing is written");
        },
      },
      present: (task: { id: string }) => task.id,
    };
    return {
      echoed,
      ports: {
        store,
        echo: async (taskId: string, request: TaskUpdateRequest) => {
          echoed.push({ taskId, request });
          return taskId;
        },
      },
    };
  }

  it("changes each distinct task once, in the order given, without an expected version", async () => {
    const { ports: value, echoed } = ports(null);
    const result = await bulkUpdateTasksUseCase(
      {
        projectId: "prj_a",
        taskIds: ["tsk_2", "tsk_1", "tsk_2", "", 3],
        patch: { status: "doing", expectedVersion: 4 },
      },
      value,
    );
    expect(result).toEqual(["tsk_2", "tsk_1"]);
    expect(echoed.map((call) => call.request)).toEqual([
      { status: "doing", expectedVersion: null },
      { status: "doing", expectedVersion: null },
    ]);
  });

  it("changes nothing when a task is not the project's", async () => {
    const { ports: value } = ports({ tsk_1: "prj_a", tsk_3: "prj_b" });
    await expect(
      bulkUpdateTasksUseCase({ projectId: "prj_a", taskIds: ["tsk_1", "tsk_3", "tsk_x"], patch: {} }, value),
    ).rejects.toMatchObject({ code: "task_not_found", status: 404 });
    await expect(
      bulkUpdateTasksUseCase({ projectId: "prj_a", taskIds: ["tsk_1", "tsk_x"], patch: {} }, value),
    ).rejects.toMatchObject({ code: "task_not_found", status: 404 });
  });

  it("refuses no tasks, too many tasks and a missing change", async () => {
    const { ports: value } = ports(null);
    await expect(bulkUpdateTasksUseCase({ projectId: "p", taskIds: "tsk_1", patch: {} }, value)).rejects.toMatchObject({
      code: "task_ids_required",
    });
    const many = Array.from({ length: bulkTaskLimit + 1 }, (_, index) => `tsk_${index}`);
    await expect(bulkUpdateTasksUseCase({ projectId: "p", taskIds: many, patch: {} }, value)).rejects.toMatchObject({
      code: "too_many_tasks",
      status: 400,
      details: { limit: 100 },
    });
    await expect(
      bulkUpdateTasksUseCase({ projectId: "p", taskIds: ["tsk_1"], patch: null }, value),
    ).rejects.toMatchObject({ code: "task_patch_required" });
  });
});

describe("parseTaskVersion", () => {
  it("reads none, whole numbers from 1 and numbers sent as text", () => {
    expect(parseTaskVersion(undefined)).toBeNull();
    expect(parseTaskVersion(null)).toBeNull();
    expect(parseTaskVersion("")).toBeNull();
    expect(parseTaskVersion(3)).toBe(3);
    expect(parseTaskVersion("7")).toBe(7);
  });

  it.each([0, -1, 1.5, "abc", "1.5", Number.NaN, 2 ** 31, true, [2], {}])("refuses %j", (value) => {
    expect(() => parseTaskVersion(value)).toThrow(
      expect.objectContaining({ code: "invalid_expected_version", status: 400 }),
    );
  });
});

describe("deleting a milestone or a category", () => {
  it("takes the milestone's tasks out of it in the same step", async () => {
    const calls: string[] = [];
    const ports: MilestoneUseCasePorts = {
      milestones: {
        list: async () => [{ id: "ms_1", projectId: "prj_a" } as Milestone],
        create: async () => true,
        update: async () => true,
        deleteAndDetachTasks: async (id) => void calls.push(id),
      },
      ids,
      clock,
    };
    await deleteMilestoneUseCase({ projectId: "prj_a", milestoneId: "ms_1" }, ports);
    await expect(deleteMilestoneUseCase({ projectId: "prj_a", milestoneId: "ms_x" }, ports)).rejects.toMatchObject({
      code: "milestone_not_found",
    });
    expect(calls).toEqual(["ms_1"]);
  });

  it("takes the category's tasks and templates out of it in the same step", async () => {
    const calls: string[] = [];
    const ports: TaskCategoryUseCasePorts = {
      categories: {
        list: async () => [{ id: "cat_1", projectId: "prj_a" } as TaskCategory],
        create: async () => true,
        update: async () => true,
        deleteAndDetachTasksAndTemplates: async (id) => void calls.push(id),
      },
      ids,
      clock,
    };
    await deleteTaskCategoryUseCase({ projectId: "prj_a", categoryId: "cat_1" }, ports);
    await expect(deleteTaskCategoryUseCase({ projectId: "prj_a", categoryId: "cat_x" }, ports)).rejects.toMatchObject({
      code: "category_not_found",
    });
    expect(calls).toEqual(["cat_1"]);
  });
});

describe("deleting a webhook endpoint", () => {
  function ports() {
    const calls: string[] = [];
    const value: WebhookEndpointUseCasePorts = {
      ids,
      clock,
      tokens: { create: () => "token", hash: async (token) => token },
      webhookEndpoints: {
        listByProject: async (projectId) =>
          projectId === "prj_a" ? [{ id: "wh_1", projectId: "prj_a" } as WebhookEndpoint] : [],
        create: async () => {},
        delete: async (projectId, endpointId) => {
          calls.push(`endpoint ${endpointId}`);
          return projectId === "prj_a" && endpointId === "wh_1";
        },
      },
      webhookEvents: { deleteByEndpoint: async (endpointId) => void calls.push(`events ${endpointId}`) },
    };
    return { ports: value, calls };
  }

  it("deletes the endpoint's events with it", async () => {
    const { ports: value, calls } = ports();
    await deleteWebhookEndpointUseCase({ projectId: "prj_a", endpointId: "wh_1" }, value);
    expect(calls).toEqual(["events wh_1", "endpoint wh_1"]);
  });

  it("deletes nothing for an endpoint of another project", async () => {
    const { ports: value, calls } = ports();
    await expect(deleteWebhookEndpointUseCase({ projectId: "prj_b", endpointId: "wh_1" }, value)).rejects.toMatchObject(
      { code: "webhook_endpoint_not_found", status: 404 },
    );
    expect(calls).toEqual([]);
  });
});
