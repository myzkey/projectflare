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
  // What was shared of AI Activity (#98): sessions and their summaries, never a client's ids.
  "ai_sessions",
  "ai_activities",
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
  "ai_sessions",
  "ai_activities",
]);

/**
 * Kinds read a parent at a time (an index gives them in that order): comments by task, wiki revisions by page, AI
 * activities by session. Their
 * rows name the parent in this column, and their cursor names it too.
 */
const exportParentColumns: Partial<Record<ProjectExportKind, string>> = {
  comments: "task_id",
  wiki_revisions: "wiki_page_id",
  ai_activities: "session_id",
};

/** Where a page of a paged kind starts: after the row with this id (and, for kinds read by parent, of this parent). */
export type ProjectExportCursor = { id: string; parentId?: string };

/** The `next` of a page that ends with this row: its id, or for kinds read by parent `["<parent id>","<id>"]`. */
export function projectExportCursor(kind: ProjectExportKind, row: Record<string, unknown>): string {
  const parent = exportParentColumns[kind];
  return parent ? JSON.stringify([String(row[parent]), String(row.id)]) : String(row.id);
}

/** The cursor a `next` stands for, or null when it is not one this kind gives. */
export function parseProjectExportCursor(kind: ProjectExportKind, value: string): ProjectExportCursor | null {
  if (!exportParentColumns[kind]) return { id: value };
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length !== 2) return null;
  const [parentId, id] = parsed as unknown[];
  return typeof parentId === "string" && typeof id === "string" ? { parentId, id } : null;
}

export function isProjectExportKind(value: unknown): value is ProjectExportKind {
  return typeof value === "string" && (projectExportKinds as readonly string[]).includes(value);
}
