// No imports: the seed script (scripts/seed) runs this file in Node without a bundler.

/**
 * A status as the project defines it (a column of its board): plain values and real booleans, independent of how a
 * database stores it (the repositories map their rows to it) or how HTTP and MCP show it (a presenter gives today's
 * JSON). `isDone`: a task in it is finished; `isArchived`: a task in it is put away.
 */
export type TaskStatusDefinition = {
  id: string;
  projectId: string;
  name: string;
  color: string;
  position: number;
  isDone: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
};

/** A status a new project starts with: its id within the project, how it shows, its place and what it means. */
export type NewTaskStatus = Pick<TaskStatusDefinition, "id" | "name" | "color" | "position" | "isDone" | "isArchived">;

/**
 * The statuses every new project starts with, in board order: three open ones, Done (finishes a task) and Archived
 * (puts it away). A project may rename, recolour, reorder or add to them afterwards.
 */
export function defaultTaskStatuses(): NewTaskStatus[] {
  return [
    { id: "todo", name: "Todo", color: "#64748b", position: 1, isDone: false, isArchived: false },
    { id: "in_progress", name: "In Progress", color: "#2563eb", position: 2, isDone: false, isArchived: false },
    { id: "review", name: "Review", color: "#d97706", position: 3, isDone: false, isArchived: false },
    { id: "done", name: "Done", color: "#16a34a", position: 4, isDone: true, isArchived: false },
    { id: "archived", name: "Archived", color: "#6b7280", position: 5, isDone: false, isArchived: true },
  ];
}
