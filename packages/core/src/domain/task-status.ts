// No imports: the seed script (scripts/seed) runs this file in Node without a bundler.

/**
 * A status as the project defines it (a column of its board): plain values and real booleans, independent of how a
 * database stores it (the repositories map their rows to it) or how HTTP and MCP show it (a presenter gives today's
 * JSON). `isDone`: a task in it is finished; `isArchived`: a task in it is put away; `isReview`: a task in it waits
 * for review (the task list's "Review" filter, `isReviewStatus`).
 */
export type TaskStatusDefinition = {
  id: string;
  projectId: string;
  name: string;
  color: string;
  position: number;
  isDone: boolean;
  isArchived: boolean;
  isReview: boolean;
  createdAt: string;
  updatedAt: string;
};

/** A status a new project starts with: its id within the project, how it shows, its place and what it means. */
export type NewTaskStatus = Pick<
  TaskStatusDefinition,
  "id" | "name" | "color" | "position" | "isDone" | "isArchived" | "isReview"
>;

/** The colour of a status made without one. */
export const defaultTaskStatusColor = "#64748b";

/**
 * The statuses every new project starts with, in board order: three open ones (Review among them, where tasks wait
 * for review), Done (finishes a task) and Archived (puts it away). A project may rename, recolour, reorder or add to
 * them afterwards.
 */
export function defaultTaskStatuses(): NewTaskStatus[] {
  return [
    { id: "todo", name: "Todo", color: "#64748b", position: 1, isDone: false, isArchived: false, isReview: false },
    {
      id: "in_progress",
      name: "In Progress",
      color: "#2563eb",
      position: 2,
      isDone: false,
      isArchived: false,
      isReview: false,
    },
    { id: "review", name: "Review", color: "#d97706", position: 3, isDone: false, isArchived: false, isReview: true },
    { id: "done", name: "Done", color: "#16a34a", position: 4, isDone: true, isArchived: false, isReview: false },
    {
      id: "archived",
      name: "Archived",
      color: "#6b7280",
      position: 5,
      isDone: false,
      isArchived: true,
      isReview: false,
    },
  ];
}

/**
 * Whether a task in this status waits for review: the project says so with the status's own flag, never by its id
 * or name (a status may be renamed or translated). A status no longer defined (null) does not.
 */
export function isReviewStatus(status: Pick<TaskStatusDefinition, "isReview"> | null | undefined): boolean {
  return Boolean(status?.isReview);
}

/**
 * The guess the flag replaced: id "review" or a name containing "review" in any case. Only for statuses stored before
 * the flag existed (migrations 0047 / postgres 0039 backfill with it; a backup from before it is restored with it).
 */
export function wasReviewStatusByName(status: { id: string; name: string }): boolean {
  return status.id === "review" || /review/i.test(status.name);
}
