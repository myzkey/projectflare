import { describe, expect, it } from "vitest";
import {
  beginRestoreUseCase,
  finishRestoreUseCase,
  restoreFileUseCase,
  restoreLinksUseCase,
  restoreRowsUseCase,
} from "../packages/core/src/application/usecases/restore-backup";
import type { BackupManifest, BackupRow, BackupTableShape } from "../packages/core/src/domain/backup";
import type { RestorePorts, RestoreRun } from "../packages/core/src/ports/backup";

const now = "2026-12-29T00:00:00.000Z";
const shapes: BackupTableShape[] = [
  { name: "users", columns: ["id", "email", "name"], key: ["id"], links: [] },
  { name: "tasks", columns: ["id", "title", "parent_task_id"], key: ["id"], links: ["parent_task_id"] },
];
const manifest: BackupManifest = {
  format: "projectflare-backup",
  formatVersion: 1,
  tables: [
    { name: "users", count: 1, columns: ["id", "email", "name"] },
    { name: "tasks", count: 2, columns: ["id", "title", "parent_task_id"] },
  ],
  files: { count: 1 },
};

/** An instance in memory: its tables, files, members and restores. */
function memory(options: { member?: boolean; files?: string[]; bucket?: boolean } = {}) {
  const tables = new Map<string, BackupRow[]>([
    ["users", [{ id: "usr_example" }]],
    ["tasks", []],
  ]);
  const files = new Map((options.files ?? []).map((key) => [key, null as string | null]));
  const runs = new Map<string, RestoreRun & { startedAt: string; finishedAt: string | null }>();
  const ports: RestorePorts = {
    restores: {
      find: async (id) => runs.get(id) ?? null,
      inProgress: async () => [...runs.values()].find((run) => run.status === "in_progress")?.id ?? null,
      start: async (id, value, startedAt) =>
        void runs.set(id, { id, status: "in_progress", manifest: value, startedAt, finishedAt: null }),
      finish: async (id, finishedAt) => {
        const run = runs.get(id);
        if (run) runs.set(id, { ...run, status: "done", finishedAt });
      },
    },
    content: {
      table: (name) => shapes.find((shape) => shape.name === name) ?? null,
      hasMember: async () => Boolean(options.member),
      clear: async () => {
        for (const name of tables.keys()) tables.set(name, []);
      },
      countRows: async (name) => tables.get(name)?.length ?? 0,
      insertRows: async (name, rows) => {
        const stored = tables.get(name) ?? [];
        for (const row of rows) if (!stored.some((other) => other.id === row.id)) stored.push(row);
        tables.set(name, stored);
      },
      setLinks: async (name, rows) => {
        for (const { key, links } of rows) {
          const row = tables.get(name)?.find((candidate) => candidate.id === key.id);
          if (row) Object.assign(row, links);
        }
      },
      fileCount: async () => files.size,
    },
    files:
      options.bucket === false ? null : { put: async (key, _body, contentType) => void files.set(key, contentType) },
    clock: { now: () => now },
  };
  return { ports, tables, files, runs };
}

const file = { contentType: "image/png", read: async () => new Uint8Array([1]).buffer };

describe("restoring a backup", () => {
  it("begins on an unused instance, takes rows, links and files, and finishes when everything is there", async () => {
    const { ports, tables, files, runs } = memory();
    await expect(beginRestoreUseCase("restore_0001", manifest, ports)).resolves.toEqual({
      restoreId: "restore_0001",
      resumed: false,
    });
    // The example rows are gone; the run is recorded at the clock's time with its manifest.
    expect(tables.get("users")).toEqual([]);
    expect(runs.get("restore_0001")).toMatchObject({ status: "in_progress", startedAt: now, manifest });
    await expect(beginRestoreUseCase("restore_0001", manifest, ports)).resolves.toEqual({
      restoreId: "restore_0001",
      resumed: true,
    });

    await restoreRowsUseCase("restore_0001", "users", [{ id: "u1", email: "a@example.com", name: null }], ports);
    const tasks = [
      { id: "t_child", title: "Child", parent_task_id: "t_parent" },
      { id: "t_parent", title: { nested: true }, parent_task_id: null },
    ];
    await expect(restoreRowsUseCase("restore_0001", "tasks", tasks, ports)).resolves.toEqual({
      table: "tasks",
      received: 2,
    });
    // Links wait until every row of the table is in.
    // A value that is an object is no column's: left out.
    expect(tables.get("tasks")).toEqual([
      { id: "t_child", title: "Child", parent_task_id: null },
      { id: "t_parent", parent_task_id: null },
    ]);
    await expect(restoreLinksUseCase("restore_0001", "tasks", tasks, ports)).resolves.toEqual({
      table: "tasks",
      linked: 1,
    });
    expect(tables.get("tasks")?.[0]).toEqual({ id: "t_child", title: "Child", parent_task_id: "t_parent" });
    await expect(restoreLinksUseCase("restore_0001", "users", "anything", ports)).resolves.toEqual({
      table: "users",
      linked: 0,
    });

    await expect(finishRestoreUseCase("restore_0001", ports)).rejects.toMatchObject({
      code: "restore_incomplete",
      status: 409,
      details: { differences: [{ name: "files", expected: 1, restored: 0 }] },
    });
    await expect(restoreFileUseCase("restore_0001", "attachments/a.png", file, ports)).resolves.toEqual({
      key: "attachments/a.png",
    });
    expect(files.get("attachments/a.png")).toBe("image/png");
    await expect(finishRestoreUseCase("restore_0001", ports)).resolves.toEqual({
      restoreId: "restore_0001",
      status: "done",
      tables: 2,
      files: 1,
    });
    expect(runs.get("restore_0001")).toMatchObject({ status: "done", finishedAt: now });
    await expect(beginRestoreUseCase("restore_0001", manifest, ports)).rejects.toMatchObject({
      code: "restore_finished",
    });
    await expect(restoreRowsUseCase("restore_0001", "users", [], ports)).rejects.toMatchObject({
      code: "restore_not_started",
    });
  });

  it("refuses a used instance, another restore and a manifest it cannot restore, writing nothing", async () => {
    for (const options of [{ member: true }, { files: ["attachments/old.png"] }]) {
      const { ports, tables, runs } = memory(options);
      await expect(beginRestoreUseCase("restore_0001", manifest, ports)).rejects.toMatchObject({
        code: "instance_not_empty",
        status: 409,
      });
      expect(tables.get("users")).toHaveLength(1);
      expect(runs.size).toBe(0);
    }
    const { ports } = memory();
    await beginRestoreUseCase("restore_0001", manifest, ports);
    await expect(beginRestoreUseCase("restore_0002", manifest, ports)).rejects.toMatchObject({
      code: "restore_in_progress",
      details: { restoreId: "restore_0001" },
    });
    for (const [id, value, code] of [
      ["short", manifest, "invalid_restore_id"],
      ["restore 0003", manifest, "invalid_restore_id"],
      ["restore_0003", { ...manifest, format: "zip" }, "invalid_backup"],
      ["restore_0003", { ...manifest, formatVersion: 2 }, "unsupported_backup_version"],
      ["restore_0003", { ...manifest, tables: null }, "invalid_backup"],
      ["restore_0003", { ...manifest, tables: [{ name: "secrets", count: 0 }] }, "unknown_backup_table"],
      [
        "restore_0003",
        { ...manifest, tables: [{ name: "users", count: 0, columns: ["id", "color"] }] },
        "backup_from_newer_version",
      ],
    ] as const) {
      await expect(beginRestoreUseCase(id, value, memory().ports), code).rejects.toMatchObject({ code });
    }
  });

  it("refuses rows and files it cannot restore", async () => {
    const { ports, files } = memory({ bucket: true });
    await beginRestoreUseCase("restore_0001", manifest, ports);
    const user = { id: "u1", email: "a@example.com", name: null };
    for (const [rows, code, details] of [
      [{}, "invalid_backup_rows", { max: 500 }],
      [Array.from({ length: 501 }, () => user), "invalid_backup_rows", { max: 500 }],
      [[null], "invalid_backup_rows", undefined],
      [[{ email: "a@example.com" }], "invalid_backup_rows", { missing: "id" }],
      [[{ ...user, color: "blue" }], "backup_from_newer_version", { table: "users", unknown: ["color"] }],
    ] as const) {
      await expect(restoreRowsUseCase("restore_0001", "users", rows, ports), code).rejects.toMatchObject({
        code,
        ...(details ? { details } : {}),
      });
    }
    await expect(restoreRowsUseCase("restore_0001", "secrets", [], ports)).rejects.toMatchObject({
      code: "unknown_backup_table",
    });
    for (const key of [null, "", ".projectflare/instance.json", "x".repeat(1025)]) {
      await expect(restoreFileUseCase("restore_0001", key, file, ports)).rejects.toMatchObject({
        code: "invalid_backup_file",
      });
    }
    expect(files.size).toBe(0);

    const bucketless = memory({ bucket: false });
    await beginRestoreUseCase("restore_0001", manifest, bucketless.ports);
    await expect(restoreFileUseCase("restore_0001", "a.png", file, bucketless.ports)).rejects.toMatchObject({
      code: "files_not_configured",
      status: 503,
    });
  });
});
