import { api, type ProjectExportManifest } from "@/shared/api";
import { createZip, withSafeEntryNames } from "@/shared/lib";

type Row = Record<string, unknown>;
type File = { name: string; data: Uint8Array };

export type ExportProgress = { kind: string; done: number; total: number };

const encoder = new TextEncoder();
const text = (value: string) => encoder.encode(value);
const str = (value: unknown) => (value === null || value === undefined ? "" : String(value));

/**
 * The project's ZIP: manifest.json (format, versions, counts, each file's size and SHA-256), data/<kind>.json with
 * the rows as stored, tasks.csv to open in a spreadsheet, the wiki as Markdown files in its tree, and with
 * `withFiles` the attachments themselves.
 */
export async function buildProjectExport(input: {
  projectId: string;
  withFiles: boolean;
  onProgress?(progress: ExportProgress): void;
}): Promise<{ blob: Blob; fileName: string }> {
  const manifest = await api.projectExport(input.projectId);
  const data: Record<string, Row[]> = {};
  for (const kind of manifest.kinds) {
    const rows: Row[] = [];
    let after: string | null = null;
    do {
      const page = await api.projectExportRows(input.projectId, kind, after);
      rows.push(...page.rows);
      after = page.next;
      input.onProgress?.({ kind, done: rows.length, total: manifest.counts[kind] ?? rows.length });
    } while (after);
    data[kind] = inFileOrder(kind, rows);
  }

  let files: File[] = [
    ...Object.entries(data).map(([kind, rows]) => ({
      name: `data/${safeName(kind) || "rows"}.json`,
      data: text(`${JSON.stringify(rows, null, 2)}\n`),
    })),
    { name: "tasks.csv", data: text(tasksCsv(data)) },
    ...wikiFiles(data.wiki_pages ?? []),
  ];
  if (input.withFiles) {
    const attachments = data.attachments ?? [];
    for (const [index, attachment] of attachments.entries()) {
      const response = await fetch(`/api/attachments/${str(attachment.id)}/content`);
      if (response.ok) {
        files.push({
          name: `attachments/${safeName(str(attachment.id))}-${safeName(str(attachment.filename)) || "file"}`,
          data: new Uint8Array(await response.arrayBuffer()),
        });
      }
      input.onProgress?.({ kind: "files", done: index + 1, total: attachments.length });
    }
  }

  // Names come from what users typed: none may lead outside the folder the ZIP is extracted to.
  files = withSafeEntryNames(files);
  const listed = await Promise.all(
    files.map(async (file) => ({ path: file.name, bytes: file.data.length, sha256: await sha256(file.data) })),
  );
  const manifestFile = {
    name: "manifest.json",
    data: text(`${JSON.stringify({ ...manifest, files: listed }, null, 2)}\n`),
  };
  const project = data.project?.[0];
  return { blob: createZip([manifestFile, ...files]), fileName: exportFileName(manifest, project) };
}

function exportFileName(manifest: ProjectExportManifest, project: Row | undefined) {
  // The day where the export was made, not in UTC.
  const at = new Date(manifest.exported_at);
  const day = `${at.getFullYear()}${String(at.getMonth() + 1).padStart(2, "0")}${String(at.getDate()).padStart(2, "0")}`;
  return `${safeName(str(project?.slug ?? project?.key ?? manifest.project_id)) || "project"}-export-${day}.zip`;
}

/**
 * A kind's rows in the order the file holds them, the API's order, except comments, wiki revisions and AI activities:
 * the API gives them a task (a page, a session) at a time, and the file keeps them in id order (by code unit, as the database orders the ids;
 * not by locale).
 */
export function inFileOrder(kind: string, rows: Row[]): Row[] {
  if (kind !== "comments" && kind !== "wiki_revisions" && kind !== "ai_activities") return rows;
  return rows.sort((a, b) => (str(a.id) < str(b.id) ? -1 : str(a.id) > str(b.id) ? 1 : 0));
}

/** Tasks as CSV (UTF-8 with a BOM, so Excel reads Japanese), names in place of ids, the key first. */
export function tasksCsv(data: Record<string, Row[]>): string {
  const project = data.project?.[0];
  const byId = (rows: Row[] | undefined) => new Map((rows ?? []).map((row) => [str(row.id), row]));
  const statuses = byId(data.statuses);
  const milestones = byId(data.milestones);
  const categories = byId(data.categories);
  const members = new Map((data.members ?? []).map((row) => [str(row.user_id), row]));
  const tasks = byId(data.tasks);
  const keyOf = (task: Row | undefined) =>
    task && project?.key && task.number !== null && task.number !== undefined
      ? `${str(project.key)}-${str(task.number)}`
      : str(task?.id);
  const tags = (task: Row) => {
    try {
      const parsed = JSON.parse(str(task.tags_json) || "[]");
      return Array.isArray(parsed) ? parsed.join(", ") : "";
    } catch {
      return "";
    }
  };
  const header = [
    "key",
    "title",
    "status",
    "assignee",
    "priority",
    "starts_on",
    "due_on",
    "progress",
    "milestone",
    "category",
    "tags",
    "parent",
    "created_at",
    "updated_at",
    "completed_at",
  ];
  // In the order of their keys (numbers); tasks without one after them.
  const ordered = [...tasks.values()].sort(
    (a, b) => (Number(a.number) || Number.MAX_SAFE_INTEGER) - (Number(b.number) || Number.MAX_SAFE_INTEGER),
  );
  const lines = ordered.map((task) =>
    [
      keyOf(task),
      task.title,
      statuses.get(str(task.status))?.name ?? task.status,
      members.get(str(task.assignee_user_id))?.name ?? task.assignee_user_id,
      task.priority,
      task.starts_on,
      task.due_on,
      task.progress,
      milestones.get(str(task.milestone_id))?.name,
      categories.get(str(task.category_id))?.name,
      tags(task),
      task.parent_task_id ? keyOf(tasks.get(str(task.parent_task_id))) || task.parent_task_id : "",
      csvTime(task.created_at),
      csvTime(task.updated_at),
      csvTime(task.completed_at),
    ].map(csvCell),
  );
  return `\uFEFF${[header, ...lines].map((cells) => cells.join(",")).join("\r\n")}\r\n`;
}

/**
 * A time as ISO 8601 in UTC ("2026-12-31T08:14:58Z"). The database writes "2026-12-31 08:14:58" (UTC, no zone) and
 * the app "2026-12-31T08:14:58.183Z": one column held both, and a spreadsheet read the first as local time. A value
 * that is not a time stays as it is.
 */
export function csvTime(value: unknown) {
  const raw = str(value);
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(\.\d+)?(Z|[+-]\d{2}(?::?\d{2})?)?$/.exec(raw);
  if (!match) return raw;
  const zone = !match[4] || match[4] === "Z" ? "Z" : match[4].length === 3 ? `${match[4]}:00` : match[4];
  const time = new Date(`${match[1]}T${match[2]}${zone}`);
  return Number.isNaN(time.getTime()) ? raw : time.toISOString().replace(/\.\d{3}Z$/, "Z");
}

/**
 * One cell, quoted when it has to be. A cell a spreadsheet would read as a formula (it starts with =, +, -, @, a tab
 * or a carriage return) gets a leading ' first, as OWASP's CSV injection guidance says: titles and names come from
 * other people, and the export is opened by an admin. The import takes that ' off again (`importRows`).
 */
export function csvCell(value: unknown) {
  const raw = str(value);
  const cell = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
}

/**
 * Each page as wiki/<its parents' names>/<its name>.md; a page with pages under it also names their folder. Pages of
 * the same name under one parent (case aside, as Windows and macOS read names) keep apart by id: the first made keeps
 * the name, the others add their id. So a page's file and its pages' folder always name the same page, whatever
 * order the rows came in.
 */
export function wikiFiles(pages: Row[]): File[] {
  const byId = new Map(pages.map((page) => [str(page.id), page]));
  const baseName = (page: Row) =>
    safeName(str(page.title)) || safeName(str(page.slug)) || safeName(str(page.id)) || "page";
  const siblings = new Map<string, Row[]>();
  for (const page of pages) {
    const parent = byId.has(str(page.parent_page_id)) ? str(page.parent_page_id) : "";
    const key = `${parent}/${baseName(page).toLowerCase()}`;
    siblings.set(key, [...(siblings.get(key) ?? []), page]);
  }
  const ownName = new Map<string, string>();
  for (const group of siblings.values()) {
    const byAge = [...group].sort(
      (a, b) => compare(str(a.created_at), str(b.created_at)) || compare(str(a.id), str(b.id)),
    );
    byAge.forEach((page, index) => {
      const name = baseName(page);
      ownName.set(str(page.id), index === 0 ? name : `${name}-${safeName(str(page.id))}`);
    });
  }
  const used = new Set<string>();
  const path = (page: Row): string[] => {
    const names: string[] = [];
    const seen = new Set<string>();
    for (let current: Row | undefined = page; current && !seen.has(str(current.id));) {
      seen.add(str(current.id));
      names.unshift(ownName.get(str(current.id)) ?? baseName(current));
      current = current.parent_page_id ? byId.get(str(current.parent_page_id)) : undefined;
    }
    return names;
  };
  return pages.map((page) => {
    let name = `wiki/${path(page).join("/")}.md`;
    // A page in a loop of parents can still meet another's name: it keeps apart by id.
    if (used.has(name.toLowerCase())) name = name.replace(/\.md$/, `-${safeName(str(page.id))}.md`);
    used.add(name.toLowerCase());
    return { name, data: text(str(page.body_markdown)) };
  });
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** A file or folder name: no slashes, control characters or characters Windows refuses, at most 80 characters. */
function safeName(value: string) {
  return value
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, "_")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 80);
}

async function sha256(data: Uint8Array) {
  const digest = await crypto.subtle.digest("SHA-256", data as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
