import { describe, expect, it } from "vitest";
import { defaultTaskStatuses, isOpenTask, isOpenTaskIn } from "../packages/core/src/domain/task";
import * as adapters from "../packages/cloudflare/src/infrastructure/adapters";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { demoAccessFacts } from "../packages/cloudflare/src/infrastructure/demo/demo-adapters";
import { demoTasks } from "../packages/cloudflare/src/infrastructure/demo/sample-data";
import { unstored } from "../packages/cloudflare/src/infrastructure/demo/unstored";
import { createTestDatabase } from "./support/databases";

// Without a database the composition root hands the use cases the demo's adapters, which implement the same ports:
// a store keeps nothing, the sample pages read the sample data, and a feature the demo lacks is null.
const demo = {} as Env;

describe("the demo's adapters (no database)", () => {
  it("are all made without a database", () => {
    const made = Object.entries(adapters)
      .filter(([name, value]) => typeof value === "function" && name !== "refuseDemoOnDeployedWorker")
      .filter(([name]) => !["createBackupRepository", "createDiagnosticsRepository"].includes(name))
      .flatMap(([name, factory]) => {
        try {
          (factory as (...args: unknown[]) => unknown)(
            demo,
            async () => {},
            async () => {},
            async () => {},
          );
          return [];
        } catch (error) {
          return [`${name}: ${String(error)}`];
        }
      });
    expect(made).toEqual([]);
  });

  it("keep nothing: what is written is not found again", async () => {
    const { tasks } = adapters.createTaskUseCasePorts(demo);
    expect(await tasks.findById("tsk_ui")).toBeNull();
    expect(await tasks.listByProjectId("prj_launch")).toEqual([]);
    const { projects } = adapters.createProjectUseCasePorts(demo);
    expect(await projects.findProject("prj_launch")).toBeNull();
    const { inbox } = adapters.createInboxUseCasePorts(demo);
    expect(await inbox.find("usr_local", "ntf_1")).toBeNull();
    expect(await adapters.createOutboxRepository(demo).find("obx_1")).toBeNull();
    expect(await adapters.findLearnedAccessConfig(demo)).toBeNull();
  });

  it("show the sample data on the pages that read it", async () => {
    expect(await adapters.createTaskReadPorts(demo).tasks.findById("tsk_ui")).toMatchObject({ id: "tsk_ui" });
    expect(await adapters.createProjectReadPorts(demo).projects.findProject("prj_launch")).toMatchObject({
      workspaceId: "ws_demo",
    });
    expect(await adapters.createWikiReadPorts(demo).wiki.listPageSummaries("prj_launch")).not.toEqual([]);
  });

  it("open everything to everyone", async () => {
    const facts = adapters.createAccessFacts(demo);
    expect(facts).toBe(demoAccessFacts);
    expect(await facts.findWorkspaceRole("ws_demo", "usr_anyone")).toBe("owner");
    expect(await facts.findProjectAccess("prj_launch", "usr_anyone")).toEqual({
      workspaceId: "ws_demo",
      workspaceRole: "owner",
      projectRole: "admin",
    });
  });

  it("have no adapter for what the demo lacks", () => {
    expect(adapters.createApiTokenUseCasePorts(demo)).toBeNull();
    expect(adapters.createUserUseCasePorts(demo)).toBeNull();
    expect(adapters.createTaskHistoryRepository(demo)).toBeNull();
    expect(adapters.createAutomationRuleRepository(demo)).toBeNull();
    expect(adapters.createAuditLogReaderRepository(demo)).toBeNull();
    expect(adapters.createAnnouncementPorts(demo)).toBeNull();
    expect(adapters.createOnboardingPorts(demo)).toBeNull();
    expect(adapters.createSystemUpdatePorts(demo)).toBeNull();
    expect(adapters.createGitHubWebhookSecretPorts(demo)).toBeNull();
  });

  it("answer a task change by echoing it, nothing saved", async () => {
    const changes = adapters.createTaskChangePorts(demo, async () => {
      throw new Error("not saved in the demo");
    });
    expect(
      adapters.createBulkTaskUpdatePorts(demo, () => ({ flow: {} as never, present: () => null })).store,
    ).toBeNull();
    expect(await changes.updateTask("tsk_ui", { status: "done", progress: 120.4 })).toEqual({
      id: "tsk_ui",
      status: "done",
      progress: 100,
    });
  });

  it("fail as a missing database does where a method has no demo answer", async () => {
    const store = unstored<{ kept(): Promise<number>; other(): Promise<number> }>({ kept: async () => 1 });
    expect(await store.kept()).toBe(1);
    await expect(store.other()).rejects.toThrow("database_required");
  });

  it("refuse a deployed Worker without its database", () => {
    expect(() => adapters.refuseDemoOnDeployedWorker(demo)).toThrow("database_required");
    expect(() => adapters.refuseDemoOnDeployedWorker({ AUTH_MODE: "development" } as Env)).not.toThrow();
  });
});

describe("the sample tasks", () => {
  it("carry their status's flags, so they are open as their status says", () => {
    const statuses = defaultTaskStatuses();
    for (const task of demoTasks()) {
      expect(task.statusIsDone).not.toBeNull();
      expect(isOpenTask({ isDone: task.statusIsDone ?? false, isArchived: task.statusIsArchived ?? false })).toBe(
        isOpenTaskIn(task, statuses),
      );
    }
  });
});

describe("the composition root with a database", () => {
  it("picks the SQL adapters", async () => {
    const db = await createTestDatabase("d1");
    expect(adapters.createAccessFacts(db.env)).not.toBe(demoAccessFacts);
    expect(adapters.createApiTokenUseCasePorts(db.env)).not.toBeNull();
    expect(adapters.createTaskHistoryRepository(db.env)).not.toBeNull();
    expect(
      adapters.createBulkTaskUpdatePorts(db.env, () => ({ flow: {} as never, present: () => null })).store,
    ).not.toBeNull();
    expect(() => adapters.refuseDemoOnDeployedWorker(db.env)).not.toThrow();
  });
});
