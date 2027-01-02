import { ApplicationError } from "../../domain/errors";
import { parseMilestoneName } from "../../domain/milestone";
import { findByName, nameKey } from "../../domain/names";
import { createTask, hasTooLongTag, type Task } from "../../domain/task";
import { parseCategoryName } from "../../domain/task-category";
import { type ChangeContext, type TaskEvent, taskEventsFor } from "../../domain/task-history";
import {
  duplicateKey,
  importDate,
  importKeyNumber,
  importName,
  importPriority,
  importTags,
  type TaskImportIssue,
  taskImportLimits,
  type TaskImportRow,
  type TaskImportRowResult,
} from "../../domain/task-import";
import { maxTasksPerProject, taskLimitReached, taskTextLimits } from "../../domain/task-input";
import type { TaskImportPorts } from "../../ports/task-import";
import type { Name } from "../../domain/values";
import { listTaskStatusesUseCase } from "./manage-tasks";

export type TaskImportRequest = {
  projectId: string;
  actorUserId: string;
  importId: unknown;
  dryRun?: unknown;
  rows: unknown;
};

export type TaskImportResponse = {
  rows: TaskImportRowResult[];
  /** Categories and milestones the rows name that the project does not have: made by the import. */
  newCategories: string[];
  newMilestones: string[];
};

const importIdPattern = /^[A-Za-z0-9_-]{8,64}$/;
const text = (value: unknown) =>
  typeof value === "string" ? value : value === null || value === undefined ? "" : String(value);

function checkImportId(value: unknown): string {
  if (typeof value !== "string" || !importIdPattern.test(value)) throw new ApplicationError("import_id_invalid", 400);
  return value;
}

/**
 * An import belongs to the person who started it: its id is shown in the history of its tasks, so another editor
 * must not add tasks under it or write its audit entry. Once finished, it takes no more tasks.
 */
async function checkImportOwner(
  ports: Pick<TaskImportPorts, "importActors" | "finishedBy">,
  projectId: string,
  importId: string,
  actorUserId: string,
) {
  const actors = await ports.importActors(projectId, importId);
  if (actors.some((actor) => actor !== actorUserId)) throw new ApplicationError("import_not_owned", 403);
  const finishedBy = await ports.finishedBy(projectId, importId);
  if (finishedBy !== null && finishedBy !== actorUserId) throw new ApplicationError("import_not_owned", 403);
  return finishedBy !== null;
}

/**
 * What a row's category or milestone cell names: one the project has, by id or by name (`findByName`), as its id;
 * a new one, as its checked name; nothing (blank); or the code of why its name cannot be one.
 */
function reference(
  cell: string | undefined,
  existing: { id: string; name: string }[],
  ids: Set<string>,
  parse: (value: string) => Name,
): { id: string | null; name: Name | null } | { error: string } {
  const value = cell?.trim() ?? "";
  if (!value) return { id: null, name: null };
  if (ids.has(value)) return { id: value, name: null };
  const found = findByName(existing, value);
  if (found) return { id: found.id, name: null };
  try {
    return { id: null, name: parse(value) };
  } catch (error) {
    if (error instanceof ApplicationError) return { error: error.code };
    throw error;
  }
}

function checkRows(value: unknown): TaskImportRow[] {
  if (!Array.isArray(value) || !value.length) throw new ApplicationError("import_rows_required", 400);
  if (value.length > taskImportLimits.requestRows) throw new ApplicationError("import_too_many_rows", 400);
  return value.map((row, index) => {
    const item = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
    const line = Number.isInteger(item.line) ? (item.line as number) : index + 2;
    const fields = [
      "key",
      "title",
      "description",
      "status",
      "priority",
      "assignee",
      "category",
      "milestone",
      "tags",
      "startsOn",
      "dueOn",
    ] as const;
    return { line, ...Object.fromEntries(fields.map((field) => [field, text(item[field])])) } as TaskImportRow;
  });
}

/**
 * Checks rows of a CSV file against the project and, without `dryRun`, makes the tasks of the rows that pass
 * (docs/csv-import.md). Statuses, assignees and priorities must exist; categories and milestones are made. A row
 * whose key is one of the project's tasks is skipped; one that looks like a task already there (title and due
 * date) is a warning, and imported if sent. Rows are written in their order, in one transaction.
 */
export async function importTasksUseCase(
  request: TaskImportRequest,
  ports: TaskImportPorts,
): Promise<TaskImportResponse> {
  const importId = checkImportId(request.importId);
  const rows = checkRows(request.rows);
  const dryRun = request.dryRun === true;
  const { projectId } = request;

  // Of the project's tasks, only those these rows could match are read: by the numbers their keys name, and by
  // their titles and due dates. Each a superset; matched exactly below.
  const numbers = new Set(rows.map((row) => importKeyNumber(row.key)).filter((number) => number !== null));
  const titles = new Set(rows.map((row) => row.title?.trim().toLowerCase() ?? "").filter(Boolean));
  const dueOns = new Set(rows.map((row) => importDate(row.dueOn)).filter((dueOn) => dueOn !== undefined));
  const [statuses, members, categories, milestones, taskCount, existingKeys, existingTitled] = await Promise.all([
    listTaskStatusesUseCase(projectId, ports),
    ports.people.listProjectMembers(projectId),
    ports.references.categories(projectId),
    ports.references.milestones(projectId),
    ports.tasks.count(projectId),
    numbers.size ? ports.existing.keysNumbered(projectId, [...numbers]) : [],
    titles.size && dueOns.size ? ports.existing.titled(projectId, { titles: [...titles], dueOns: [...dueOns] }) : [],
  ]);
  const statusByName = new Map<string, string>();
  for (const status of statuses) {
    statusByName.set(importName(status.id), status.id);
    statusByName.set(importName(status.name), status.id);
  }
  const memberByEmail = new Map(members.map((member) => [importName(member.email), member.userId]));
  const memberByName = new Map<string, string | null>();
  for (const member of members) {
    const name = importName(member.name ?? "");
    if (!name) continue;
    // Two members with the same name: neither is chosen by it.
    memberByName.set(name, memberByName.has(name) ? null : member.userId);
  }
  const memberIds = new Set(members.map((member) => member.userId));
  const categoryIds = new Set(categories.map((category) => category.id));
  const milestoneIds = new Set(milestones.map((milestone) => milestone.id));
  const keys = new Set(existingKeys.map((key) => importName(key)).filter(Boolean));
  const seen = new Set(existingTitled.map((task) => duplicateKey(task.title, task.dueOn)));

  // Names the project has no category or milestone for, by `nameKey`: one is made for each, however many rows.
  const newCategories = new Map<string, Name>();
  const newMilestones = new Map<string, Name>();
  type Checked = {
    row: TaskImportRow;
    result: TaskImportRowResult;
    values?: Omit<Parameters<typeof createTask>[0], "id" | "now"> & {
      categoryName: Name | null;
      milestoneName: Name | null;
    };
  };
  const checked: Checked[] = rows.map((row) => {
    const errors: TaskImportIssue[] = [];
    const warnings: TaskImportIssue[] = [];
    const result: TaskImportRowResult = { line: row.line, result: "ok", errors, warnings };
    if (row.key && keys.has(importName(row.key))) {
      result.result = "skipped";
      warnings.push({ field: "key", code: "task_exists" });
      return { row, result };
    }
    const title = row.title?.trim() ?? "";
    if (!title) errors.push({ field: "title", code: "title_required" });
    else if (title.length > taskTextLimits.title) errors.push({ field: "title", code: "title_too_long" });
    if ((row.description?.length ?? 0) > taskTextLimits.description) {
      errors.push({ field: "description", code: "description_too_long" });
    }
    let status: string | undefined;
    if (row.status?.trim()) {
      status = statusByName.get(importName(row.status));
      if (!status) errors.push({ field: "status", code: "task_status_not_found" });
    }
    const priority = importPriority(row.priority);
    if (priority === undefined) errors.push({ field: "priority", code: "priority_invalid" });
    let assignee: string | null = null;
    if (row.assignee?.trim()) {
      const name = importName(row.assignee);
      assignee =
        memberByEmail.get(name) ??
        memberByName.get(name) ??
        (memberIds.has(row.assignee.trim()) ? row.assignee.trim() : null);
      if (!assignee) errors.push({ field: "assignee", code: "assignee_not_member" });
    }
    const startsOn = importDate(row.startsOn);
    if (startsOn === undefined) errors.push({ field: "startsOn", code: "date_invalid" });
    const dueOn = importDate(row.dueOn);
    if (dueOn === undefined) errors.push({ field: "dueOn", code: "date_invalid" });
    if (startsOn && dueOn && startsOn > dueOn) errors.push({ field: "dueOn", code: "due_before_start" });

    // A category or milestone by id, or by the name of one the project has (case aside: "design" is "Design"),
    // or else a new one, whose name is held to the rules of its own route.
    const category = reference(row.category, categories, categoryIds, (value) =>
      parseCategoryName(value, { field: "category" }),
    );
    const milestone = reference(row.milestone, milestones, milestoneIds, (value) =>
      parseMilestoneName(value, { field: "milestone" }),
    );
    if ("error" in category) errors.push({ field: "category", code: category.error });
    if ("error" in milestone) errors.push({ field: "milestone", code: milestone.error });
    if (hasTooLongTag(row.tags)) errors.push({ field: "tags", code: "tag_too_long" });

    if (errors.length || "error" in category || "error" in milestone) {
      result.result = "error";
      return { row, result };
    }
    // The first spelling a new name is typed in is the one it is made under.
    if (category.name && !newCategories.has(nameKey(category.name))) {
      newCategories.set(nameKey(category.name), category.name);
    }
    if (milestone.name && !newMilestones.has(nameKey(milestone.name))) {
      newMilestones.set(nameKey(milestone.name), milestone.name);
    }
    const duplicate = duplicateKey(title, dueOn ?? null);
    if (seen.has(duplicate)) {
      result.result = "warning";
      warnings.push({ field: "title", code: "possible_duplicate" });
    }
    seen.add(duplicate);
    return {
      row,
      result,
      values: {
        projectId,
        title,
        description: row.description || null,
        status: status ?? statuses[0]?.id ?? "todo",
        priority: priority ?? "medium",
        assigneeUserId: assignee,
        categoryId: category.id,
        milestoneId: milestone.id,
        categoryName: category.name,
        milestoneName: milestone.name,
        tags: importTags(row.tags),
        startsOn: startsOn ?? null,
        dueOn: dueOn ?? null,
        source: "import",
      },
    };
  });

  // Past the project's task limit the whole request is refused, dry run included, before anything is made.
  if (taskCount + checked.filter((item) => item.values).length > maxTasksPerProject) throw taskLimitReached();

  const response: TaskImportResponse = {
    rows: checked.map((item) => item.result),
    newCategories: [...newCategories.values()],
    newMilestones: [...newMilestones.values()],
  };
  if (dryRun) return response;
  if (await checkImportOwner(ports, projectId, importId, request.actorUserId)) {
    throw new ApplicationError("import_finished", 409);
  }

  // The new categories and milestones, one each however many rows name them. Made under the name as first typed;
  // one made since the check under another case is not made twice (the port finds the exact name, `findByName`
  // was asked above).
  const categoryIdOf = new Map<string, string | null>();
  const milestoneIdOf = new Map<string, string | null>();
  for (const [key, name] of newCategories) {
    categoryIdOf.set(
      key,
      await ports.references.categoryIdByName(projectId, name, { id: ports.ids.create(), now: ports.clock.now() }),
    );
  }
  for (const [key, name] of newMilestones) {
    milestoneIdOf.set(
      key,
      await ports.references.milestoneIdByName(projectId, name, null, {
        id: ports.ids.create(),
        now: ports.clock.now(),
      }),
    );
  }

  const context: ChangeContext = {
    actorUserId: request.actorUserId,
    actorType: "user",
    source: "import",
    operationId: importId,
    automationDepth: 0,
  };
  const now = ports.clock.now();
  const doneStatuses = new Set(statuses.filter((status) => status.isDone).map((status) => status.id));
  const items: { task: Task; events: TaskEvent[]; result: TaskImportRowResult }[] = [];
  for (const item of checked) {
    if (!item.values) continue;
    const { categoryName, milestoneName, ...values } = item.values;
    const task = createTask({
      ...values,
      id: ports.ids.create(),
      categoryId: values.categoryId ?? (categoryName ? (categoryIdOf.get(nameKey(categoryName)) ?? null) : null),
      milestoneId: values.milestoneId ?? (milestoneName ? (milestoneIdOf.get(nameKey(milestoneName)) ?? null) : null),
      now,
    });
    if (doneStatuses.has(task.status)) task.completedAt = task.createdAt;
    const events = taskEventsFor(
      task,
      [{ field: "created", oldValue: null, newValue: { title: task.title, status: task.status } }],
      context,
      now,
      () => ports.ids.create(),
    );
    items.push({ task, events, result: item.result });
  }
  if (items.length) {
    const written = await ports.writer.createMany(items.map(({ task, events }) => ({ task, events })));
    if (!written.ok) throw taskLimitReached();
    for (const item of items) item.result.taskId = item.task.id;
    // Each task's follow-up work (automations, notifications), as for a task made in the app: sent on together.
    await ports.followUps.requestAll(items.map((item) => item.events));
  }
  return response;
}

/**
 * The one audit entry of an import, when its last chunk is sent: how many tasks it made (counted from their
 * history), and what the page reports of the rest.
 */
export async function finishTaskImportUseCase(
  request: {
    projectId: string;
    actorUserId: string;
    importId: unknown;
    fileName?: unknown;
    skipped?: unknown;
    failed?: unknown;
    newCategories?: unknown;
    newMilestones?: unknown;
  },
  ports: Pick<TaskImportPorts, "audit" | "workspaceOf" | "countImported" | "importActors" | "finishedBy">,
): Promise<{ created: number }> {
  const importId = checkImportId(request.importId);
  // Only its owner finishes it. Reported twice by them (a retry): one entry still.
  if (await checkImportOwner(ports, request.projectId, importId, request.actorUserId)) {
    return { created: await ports.countImported(request.projectId, importId) };
  }
  const count = (value: unknown) => (Number.isInteger(value) && (value as number) >= 0 ? (value as number) : 0);
  const names = (value: unknown) =>
    Array.isArray(value)
      ? value
          .filter((item): item is string => typeof item === "string")
          .slice(0, 100)
          .map((item) => item.slice(0, 100))
      : [];
  const created = await ports.countImported(request.projectId, importId);
  await ports.audit.record({
    workspaceId: await ports.workspaceOf(request.projectId),
    projectId: request.projectId,
    actorUserId: request.actorUserId,
    actorType: "user",
    source: "ui",
    operationId: importId,
    action: "tasks.imported",
    targetType: "project",
    targetId: request.projectId,
    outcome: "success",
    metadata: {
      importId,
      fileName: typeof request.fileName === "string" ? request.fileName.slice(0, 200) : null,
      created,
      skipped: count(request.skipped),
      failed: count(request.failed),
      newCategories: names(request.newCategories),
      newMilestones: names(request.newMilestones),
    },
  });
  return { created };
}
