/** The export of one project: a ZIP made by the browser from the rows the API gives, a kind at a time. */
export const projectExportFormat = "projectflare-project-export";
export const projectExportFormatVersion = 1;

/** What an export holds, in the order it is read. Rows are the database's, with its column names. */
export const projectExportKinds = [
  "project",
  "members",
  "statuses",
  "milestones",
  "categories",
  "labels",
  "tasks",
  "dependencies",
  "comments",
  "events",
  "wiki_pages",
  "wiki_revisions",
  "attachments",
  "automations",
  "task_templates",
  "saved_views",
] as const;

export type ProjectExportKind = (typeof projectExportKinds)[number];

/** Kinds that can be large: read in pages, by id. The others come whole. */
export const pagedExportKinds: ReadonlySet<ProjectExportKind> = new Set([
  "tasks",
  "comments",
  "events",
  "wiki_pages",
  "wiki_revisions",
  "attachments",
]);

/**
 * Where a page of a paged kind starts: after the row with this id. Comments are read a task at a time (an index
 * gives them in that order), so their cursor also names the task.
 */
export type ProjectExportCursor = { id: string; taskId?: string };

/** The `next` of a page that ends with this row: its id, or for comments `["<task id>","<comment id>"]`. */
export function projectExportCursor(kind: ProjectExportKind, row: Record<string, unknown>): string {
  return kind === "comments" ? JSON.stringify([String(row.task_id), String(row.id)]) : String(row.id);
}

/** The cursor a `next` stands for, or null when it is not one this kind gives. */
export function parseProjectExportCursor(kind: ProjectExportKind, value: string): ProjectExportCursor | null {
  if (kind !== "comments") return { id: value };
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length !== 2) return null;
  const [taskId, id] = parsed as unknown[];
  return typeof taskId === "string" && typeof id === "string" ? { taskId, id } : null;
}

export function isProjectExportKind(value: unknown): value is ProjectExportKind {
  return typeof value === "string" && (projectExportKinds as readonly string[]).includes(value);
}
