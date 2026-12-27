import { describe, expect, it, vi } from "vitest";
import { limitPolicy } from "../packages/core/src/application/usecases/limit-policy";
import { uploadAttachmentUseCase } from "../packages/core/src/application/usecases/manage-attachments";
import {
  getInstanceSettingsUseCase,
  saveInstanceLimitsUseCase,
  setInstanceStateUseCase,
} from "../packages/core/src/application/usecases/manage-instance";
import { createProjectTaskUseCase } from "../packages/core/src/application/usecases/manage-tasks";
import {
  applyInstanceSettings,
  checkLimits,
  defaultInstanceSettings,
  type InstanceLimits,
  type InstanceSettings,
  instanceStateOf,
  storedLimits,
} from "../packages/core/src/domain/instance";
import { writeWithinLimit } from "../packages/core/src/domain/limit-policy";
import { maxOwnedWorkspaces } from "../packages/core/src/domain/project";
import { maxTasksPerProject } from "../packages/core/src/domain/task-input";
import type { AttachmentUseCasePorts } from "../packages/core/src/ports/attachments";
import type { LimitPorts, UsagePort } from "../packages/core/src/ports/instance";
import type { TaskCreateResult, TaskUseCasePorts } from "../packages/core/src/ports/tasks";

function limitPorts(limits: InstanceLimits, usage: Partial<UsagePort> = {}): LimitPorts {
  return {
    settings: { read: async () => ({ ...defaultInstanceSettings, limits }) },
    usage: {
      countProjects: async () => 0,
      countMembers: async () => 0,
      storageBytes: async () => 0,
      countOwnedWorkspaces: async () => 0,
      ...usage,
    },
  };
}

describe("instance settings domain", () => {
  it("takes only known limits, each a whole number of at least 0, null removing one", () => {
    expect(checkLimits({ maxProjects: 3, maxMembers: null })).toEqual({ maxProjects: 3 });
    for (const bad of [null, [], "x", { maxProjects: -1 }, { maxProjects: 1.5 }, { maxPlans: 1 }]) {
      expect(() => checkLimits(bad)).toThrow(expect.objectContaining({ code: "invalid_limits", status: 400 }));
    }
    // Stored limits never refuse a request: anything invalid is none.
    expect(storedLimits({ maxProjects: "3" })).toEqual({});
  });

  it("takes active or read-only with a trimmed reason of at most 200 characters", () => {
    expect(instanceStateOf({ state: "read_only", reason: `  ${"r".repeat(250)}  ` })).toEqual({
      state: "read_only",
      stateReason: "r".repeat(200),
    });
    expect(instanceStateOf({ state: "active", reason: "   " })).toEqual({ state: "active", stateReason: null });
    expect(() => instanceStateOf({ state: "paused" })).toThrow(expect.objectContaining({ code: "invalid_state" }));
  });

  it("keeps what a change leaves out, and clears the reason when switching to active", () => {
    const current: InstanceSettings = { limits: { maxProjects: 2 }, state: "read_only", stateReason: "backup" };
    expect(applyInstanceSettings(current, { limits: { maxMembers: 1 } })).toEqual({
      limits: { maxMembers: 1 },
      state: "read_only",
      stateReason: "backup",
    });
    expect(applyInstanceSettings(current, { state: "active", stateReason: "ignored" })).toEqual({
      limits: { maxProjects: 2 },
      state: "active",
      stateReason: null,
    });
  });

  it("saves through the port, starting from the stored settings", async () => {
    let stored: InstanceSettings = { limits: { maxProjects: 1 }, state: "read_only", stateReason: "x" };
    const ports = {
      settings: {
        read: async () => defaultInstanceSettings,
        readFresh: vi.fn(async () => stored),
        save: vi.fn(async (next: InstanceSettings) => void (stored = next)),
      },
    };
    await expect(saveInstanceLimitsUseCase({ maxStorageBytes: 10 }, ports)).resolves.toEqual({
      limits: { maxStorageBytes: 10 },
      state: "read_only",
      stateReason: "x",
    });
    await expect(setInstanceStateUseCase({ state: "active" }, ports)).resolves.toMatchObject({ stateReason: null });
    expect(stored).toEqual({ limits: { maxStorageBytes: 10 }, state: "active", stateReason: null });
    await expect(saveInstanceLimitsUseCase({ maxProjects: -1 }, ports)).rejects.toMatchObject({
      code: "invalid_limits",
    });
    expect(ports.settings.save).toHaveBeenCalledTimes(2);
    await expect(getInstanceSettingsUseCase(ports)).resolves.toBe(defaultInstanceSettings);
  });
});

describe("LimitPolicy", () => {
  const refuse = (max: number) => Object.assign(new Error("limit_reached"), { max }) as never;

  it("writes without counting when there is no limit", async () => {
    const count = vi.fn(async () => 99);
    const write = vi.fn(async () => "written");
    await expect(writeWithinLimit({ max: undefined, adds: 1, count, refuse, write, undo: vi.fn() })).resolves.toBe(
      "written",
    );
    expect(count).not.toHaveBeenCalled();
  });

  it("refuses before writing when the limit is used up", async () => {
    const write = vi.fn(async () => undefined);
    await expect(
      writeWithinLimit({ max: 3, adds: 1, count: async () => 3, refuse, write, undo: vi.fn() }),
    ).rejects.toMatchObject({ max: 3 });
    expect(write).not.toHaveBeenCalled();
  });

  it("undoes and refuses when concurrent writes passed the limit together", async () => {
    let n = 2;
    const undo = vi.fn(async () => void n--);
    await expect(
      writeWithinLimit({
        max: 3,
        adds: 1,
        count: async () => n,
        refuse,
        write: async () => void (n += 2), // another write landed at the same moment
        undo,
      }),
    ).rejects.toMatchObject({ max: 3 });
    expect(undo).toHaveBeenCalledOnce();
  });

  it("only checks after when the write adds nothing new", async () => {
    const count = vi.fn(async () => 5);
    await expect(
      writeWithinLimit({ max: 5, adds: 0, count, refuse, write: async () => undefined, undo: vi.fn() }),
    ).resolves.toBeUndefined();
    expect(count).toHaveBeenCalledOnce();
  });

  it("answers limit_reached with the instance limit, and workspace_limit_reached for owned organizations", async () => {
    const policy = limitPolicy(limitPorts({ maxMembers: 2, maxAttachmentBytes: 10 }, { countMembers: async () => 2 }));
    const change = { write: vi.fn(async () => undefined), undo: vi.fn(async () => undefined) };
    await expect(policy.withinInstanceLimit("maxMembers", 1, change)).rejects.toMatchObject({
      code: "limit_reached",
      status: 409,
      details: { limit: "maxMembers", max: 2 },
    });
    // Joining another organization adds nobody new: not refused while the count stays within the limit.
    await expect(policy.withinInstanceLimit("maxMembers", 0, change)).resolves.toBeUndefined();
    await expect(policy.withinInstanceLimit("maxProjects", 1, change)).resolves.toBeUndefined();
    await expect(policy.checkAttachmentSize(10)).resolves.toBeUndefined();
    await expect(policy.checkAttachmentSize(11)).rejects.toMatchObject({
      details: { limit: "maxAttachmentBytes", max: 10 },
    });

    const owner = limitPolicy(limitPorts({}, { countOwnedWorkspaces: async () => maxOwnedWorkspaces }));
    await expect(owner.withinOwnedWorkspaces("usr_1", change)).rejects.toMatchObject({
      code: "workspace_limit_reached",
      details: { limit: "ownedWorkspaces", max: maxOwnedWorkspaces },
    });
  });
});

describe("limits in use cases", () => {
  it("refuses an attachment over the file limit before storing it, and undoes one over the storage limit", async () => {
    let bytes = 0;
    const records = new Map<string, number>();
    const ports: AttachmentUseCasePorts = {
      ids: { create: () => `att_${records.size + 1}` },
      clock: { now: () => "2026-12-27T00:00:00.000Z" },
      attachments: {
        findOwner: async () => ({ workspace_id: "ws", project_id: "prj" }),
        create: vi.fn(async (attachment) => {
          records.set(attachment.id, attachment.byte_size);
          bytes += attachment.byte_size + 100; // a concurrent upload landed too
        }),
        delete: vi.fn(async (id) => void records.delete(id)),
        listForOwner: async () => [],
        findById: async () => null,
      },
      storage: { put: vi.fn(async () => undefined), get: async () => null, delete: vi.fn(async () => undefined) },
      limits: limitPorts({ maxAttachmentBytes: 20, maxStorageBytes: 50 }, { storageBytes: async () => bytes }),
    };
    const png = (size: number) => {
      const body = new Uint8Array(size);
      body.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      return body.buffer;
    };
    const upload = (size: number) =>
      uploadAttachmentUseCase(
        {
          ownerType: "task",
          ownerId: "tsk",
          filename: "x.png",
          contentType: "image/png",
          body: png(size),
          createdByUserId: null,
        },
        ports,
      );

    await expect(upload(21)).rejects.toMatchObject({ details: { limit: "maxAttachmentBytes", max: 20 } });
    expect(ports.storage.put).not.toHaveBeenCalled();

    await expect(upload(16)).rejects.toMatchObject({ details: { limit: "maxStorageBytes", max: 50 } });
    expect(ports.attachments.delete).toHaveBeenCalledWith("att_1");
    expect(records.size).toBe(0);
    expect(ports.storage.delete).toHaveBeenCalledOnce();
  });

  function taskPorts(count: number, result: TaskCreateResult): TaskUseCasePorts {
    return {
      ids: { create: () => "tsk_new" },
      clock: { now: () => "2026-12-27T00:00:00.000Z" },
      tasks: {
        count: vi.fn(async () => count),
        create: vi.fn(async () => result),
        listStatuses: async () => [],
        findById: async () => null,
        treeVersion: async () => 0,
        listByProjectId: async () => [],
        taxonomyBelongsToProject: async () => true,
      } as unknown as TaskUseCasePorts["tasks"],
    };
  }
  const tooMany = {
    code: "limit_reached",
    status: 409,
    details: { limit: "tasksPerProject", max: maxTasksPerProject },
  };

  it("refuses a task past the project's limit before writing it", async () => {
    const ports = taskPorts(maxTasksPerProject, { ok: true });
    await expect(createProjectTaskUseCase({ projectId: "prj", title: "One more" }, ports)).rejects.toMatchObject(
      tooMany,
    );
    expect(ports.tasks.create).not.toHaveBeenCalled();
  });

  it("raises the limit error itself when the write's atomic guard refused it", async () => {
    const ports = taskPorts(maxTasksPerProject - 1, { ok: false, reason: "limit" });
    await expect(createProjectTaskUseCase({ projectId: "prj", title: "Raced" }, ports)).rejects.toMatchObject(tooMany);
    expect(ports.tasks.create).toHaveBeenCalledOnce();
  });
});
