import type { AuditLog } from "./audit";
import type { TaskFlowPorts } from "./task-flow";
import type { Task } from "../domain/task";
import type { TaskEvent } from "../domain/task-history";

/** What an import reads and writes besides the task flow's ports (docs/csv-import.md). */
export type TaskImportPorts = TaskFlowPorts & {
  /** The people who can be assigned in the project: matched by e-mail, then by name. */
  people: { listProjectMembers(projectId: string): Promise<{ userId: string; email: string; name: string | null }[]> };
  /**
   * Writes new tasks with their history and follow-up work, in order, in one transaction. Refused atomically
   * (`reason: "limit"`, nothing written) when they would take the project past `maxTasksPerProject`.
   */
  writer: {
    createMany(items: { task: Task; events: TaskEvent[] }[]): Promise<{ ok: true } | { ok: false; reason: "limit" }>;
  };
  /**
   * The project's tasks a request's rows may match, read for those rows only (never the whole project). Each may
   * return more than matches: whether a row matches is the use case's (`importName`, `duplicateKey`).
   */
  existing: {
    /** The keys (PF-142) of the project's tasks numbered one of `numbers`. */
    keysNumbered(projectId: string, numbers: number[]): Promise<string[]>;
    /**
     * Title and due date of the project's tasks due on one of `dueOns` (null: no due date) whose title, trimmed and
     * in lower case, may be one of `titles` (given trimmed and in lower case).
     */
    titled(
      projectId: string,
      wanted: { titles: string[]; dueOns: (string | null)[] },
    ): Promise<{ title: string; dueOn: string | null }[]>;
  };
  audit: AuditLog;
  workspaceOf(projectId: string): Promise<string | null>;
  /** How many tasks an import made in the project (their created events carry its id). */
  countImported(projectId: string, importId: string): Promise<number>;
  /** Who made the tasks an import has written so far (the actors of their created events): its owner, or nobody yet. */
  importActors(projectId: string, importId: string): Promise<string[]>;
  /** Who wrote the import's audit entry (its last chunk was already reported), or null while it is not written. */
  finishedBy(projectId: string, importId: string): Promise<string | null>;
};
