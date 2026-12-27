import type { AuditLog } from "./audit";
import type { TaskFlowPorts } from "./task-flow";
import type { Task } from "../domain/task";
import type { TaskEvent } from "../domain/task-history";

/** What an import reads and writes besides the task flow's ports (docs/csv-import.md). */
export type TaskImportPorts = TaskFlowPorts & {
  /** The people who can be assigned in the project: matched by e-mail, then by name. */
  people: { listProjectMembers(projectId: string): Promise<{ user_id: string; email: string; name: string | null }[]> };
  catalog: {
    categories(projectId: string): Promise<{ id: string; name: string }[]>;
    milestones(projectId: string): Promise<{ id: string; name: string }[]>;
  };
  /** Writes new tasks with their history and follow-up work, in order, in one transaction. */
  writer: { createMany(items: { task: Task; events: TaskEvent[] }[]): Promise<void> };
  audit: AuditLog;
  workspaceOf(projectId: string): Promise<string | null>;
  /** How many tasks an import made in the project (their created events carry its id). */
  countImported(projectId: string, importId: string): Promise<number>;
  /** Who made the tasks an import has written so far (the actors of their created events): its owner, or nobody yet. */
  importActors(projectId: string, importId: string): Promise<string[]>;
  /** Who wrote the import's audit entry (its last chunk was already reported), or null while it is not written. */
  finishedBy(projectId: string, importId: string): Promise<string | null>;
};
