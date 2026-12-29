import { CliError } from "../application/errors.ts";
import {
  createTask,
  listStatuses,
  readMe,
  readProject,
  readTask,
  readTaskByKey,
  readTaskList,
  type Task,
  type TaskStatus,
  updateTask,
} from "../application/server-data.ts";
import { parseTaskArgument } from "../application/values.ts";
import type { Command, CommandContext, OptionDefinition } from "./command.ts";
import {
  profileOption,
  projectOption,
  type ServerSession,
  serverSession,
  sessionProject,
  stringOption,
} from "./server.ts";
import { formatTable, plain } from "./table.ts";

/**
 * `projectflare task ...`: a project's tasks as the server gives them (docs/cli.md#task-list). Filtering and order
 * are only how the list is shown; what a task is and who may see it is the server's.
 */

export const taskOption = {
  name: "task",
  description: "The task: its key (PRO-12), its number in the project (12) or its id",
  required: true,
} as const;

/** The task a command line names: by id, by key in the token's organization, or by number in the project. */
export async function findTask(session: ServerSession, input: string, signal: AbortSignal): Promise<Task> {
  const target = parseTaskArgument(input, "task");
  const { api } = session;
  if ("id" in target) return readTask(api, target.id, signal);
  if ("key" in target) {
    const { organization } = await readMe(api, signal);
    if (!organization) throw new CliError("invalid_response", "The server named no organization for the token.");
    return readTaskByKey(api, organization.id, target.key, signal);
  }
  const project = await readProject(api, await sessionProject(session), signal);
  if (typeof project.key !== "string" || !project.key) {
    throw new CliError("invalid_argument", "task: the project has no key; give the task's id.");
  }
  return readTaskByKey(api, project.workspaceId, `${project.key}-${target.number}`, signal);
}

/** The status `--status` names: its id, or its name in any case; exit 2 when none or several match. */
function selectStatus(statuses: readonly TaskStatus[], input: string): TaskStatus {
  const byId = statuses.find((status) => status.id === input);
  if (byId) return byId;
  const named = statuses.filter((status) => status.name.toLowerCase() === input.toLowerCase());
  if (named.length === 1) return named[0] as TaskStatus;
  const known = statuses.map((status) => `${status.id} (${status.name})`).join(", ");
  const problem = named.length ? "names several statuses; give its id" : "names no status of the project";
  throw new CliError("invalid_argument", `--status ${input} ${problem}. Statuses: ${known || "none"}.`);
}

const position = (status: TaskStatus | undefined) =>
  typeof status?.position === "number" ? status.position : Number.MAX_SAFE_INTEGER;
const number = (task: Task) => (typeof task.number === "number" ? task.number : Number.MAX_SAFE_INTEGER);

const taskListCommand: Command = {
  name: "task list",
  summary: "List the project's open tasks",
  options: {
    profile: profileOption,
    project: projectOption,
    all: { type: "boolean", description: "Also list the tasks in done and archived statuses" },
    status: { type: "string", valueName: "status", description: "Only the tasks in this status (its id or name)" },
    assignee: {
      type: "string",
      valueName: "user",
      description: "Only the tasks assigned to 'me', 'none' or a user id",
    },
  },
  async run(context) {
    const session = serverSession(context);
    const { signal } = context;
    const projectId = await sessionProject(session);
    const [{ tasks }, statuses] = await Promise.all([
      readTaskList(session.api, projectId, { signal }),
      listStatuses(session.api, projectId, signal),
    ]);
    const statusOf = new Map(statuses.map((status) => [status.id, status]));
    const statusInput = stringOption(context, "status");
    const only = statusInput === undefined ? undefined : selectStatus(statuses, statusInput);
    const assigneeInput = stringOption(context, "assignee");
    const assignee =
      assigneeInput === undefined
        ? undefined
        : assigneeInput === "none"
          ? null
          : assigneeInput === "me"
            ? (await readMe(session.api, signal)).user.id
            : assigneeInput;
    const open = (task: Task) => {
      const status = statusOf.get(String(task.status));
      return !status?.isDone && !status?.isArchived;
    };
    const shown = tasks
      .filter((task) => (only ? task.status === only.id : context.options.all === true || open(task)))
      .filter((task) => assignee === undefined || (task.assigneeUserId ?? null) === assignee)
      .sort(
        (a, b) =>
          position(statusOf.get(String(a.status))) - position(statusOf.get(String(b.status))) || number(a) - number(b),
      );
    const text = shown.length
      ? formatTable(
          ["KEY", "STATUS", "PRIORITY", "DUE", "TITLE"],
          shown.map((task) => [
            task.taskKey ?? task.id,
            statusOf.get(String(task.status))?.name ?? task.status,
            task.priority ?? "-",
            task.dueOn ?? "-",
            task.title,
          ]),
        )
      : only || assignee !== undefined || context.options.all
        ? "No tasks."
        : "No open tasks. --all lists the done and archived ones too.";
    return { data: shown, text };
  },
};

function field(label: string, value: unknown): string {
  const shown = value === null || value === undefined || value === "" ? "-" : value;
  return `${`${label}:`.padEnd(11)}${plain(shown)}`;
}

/** A task for people: its key and title, its fields, then its description line by line. */
function formatTask(task: Task): string {
  const tags = Array.isArray(task.tags) ? task.tags.map(plain).join(", ") : "";
  const lines = [
    `${plain(task.taskKey ?? task.id)}  ${plain(task.title)}`,
    "",
    field("Status", task.statusName ?? task.status),
    field("Priority", task.priority),
    field("Assignee", task.assigneeName ?? task.assigneeUserId),
    field("Starts", task.startsOn),
    field("Due", task.dueOn),
    field("Progress", typeof task.progress === "number" ? `${task.progress}%` : null),
    field("Tags", tags),
    ...(task.categoryName ? [field("Category", task.categoryName)] : []),
    ...(task.milestoneName ? [field("Milestone", task.milestoneName)] : []),
    field("Created", task.createdAt),
    field("Updated", task.updatedAt),
    field("ID", task.id),
  ];
  if (typeof task.description === "string" && task.description.trim()) {
    lines.push("", ...task.description.split(/\r?\n/).map((line) => plain(line.replaceAll("\t", "    "))));
  }
  return lines.join("\n");
}

const taskViewCommand: Command = {
  name: "task view",
  summary: "Show one task with its description",
  positionals: [taskOption],
  options: { profile: profileOption, project: projectOption },
  async run(context) {
    const task = await findTask(serverSession(context), context.args.task ?? "", context.signal);
    return { data: task, text: formatTask(task) };
  },
};

/** The fields `task create` and `task update` share; `none` clears one where the server allows it. */
const fieldOptions = {
  description: {
    type: "string",
    valueName: "text",
    description: "The description (Markdown); '-' reads it from stdin",
  },
  status: { type: "string", valueName: "status", description: "The status, by id or name" },
  priority: { type: "string", valueName: "priority", description: "low, medium, high or urgent" },
  assignee: { type: "string", valueName: "user", description: "'me', 'none' or a project member's user id" },
  starts: { type: "string", valueName: "date", description: "The start date, YYYY-MM-DD, or 'none'" },
  due: { type: "string", valueName: "date", description: "The due date, YYYY-MM-DD, or 'none'" },
  tags: { type: "string", valueName: "tags", description: "The tags, separated by commas ('' for none)" },
  parent: { type: "string", valueName: "task", description: "The parent task (key, number or id), or 'none'" },
} as const satisfies Record<string, OptionDefinition>;

const orNull = (value: string) => (value === "none" ? null : value);

/**
 * The request body from the options given: only those, so an update changes nothing else. Names are turned into
 * what the server takes (a status name into its id, `me` into the user, a parent task into its id); the values
 * themselves are the server's to check.
 */
async function taskBody(
  context: CommandContext,
  session: ServerSession,
  projectId: () => Promise<string>,
): Promise<Record<string, unknown>> {
  const { signal } = context;
  const body: Record<string, unknown> = {};
  const title = stringOption(context, "title");
  if (title !== undefined) body.title = title;
  const description = stringOption(context, "description");
  if (description !== undefined) {
    body.description = description === "-" ? await context.ports.input.readStdin(signal) : description;
  }
  const status = stringOption(context, "status");
  if (status !== undefined)
    body.status = selectStatus(await listStatuses(session.api, await projectId(), signal), status).id;
  const priority = stringOption(context, "priority");
  if (priority !== undefined) body.priority = priority;
  const assignee = stringOption(context, "assignee");
  if (assignee !== undefined) {
    body.assigneeUserId = assignee === "me" ? (await readMe(session.api, signal)).user.id : orNull(assignee);
  }
  const starts = stringOption(context, "starts");
  if (starts !== undefined) body.startsOn = orNull(starts);
  const due = stringOption(context, "due");
  if (due !== undefined) body.dueOn = orNull(due);
  const tags = stringOption(context, "tags");
  if (tags !== undefined) {
    body.tags = tags
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);
  }
  const parent = stringOption(context, "parent");
  if (parent !== undefined) body.parentTaskId = parent === "none" ? null : (await findTask(session, parent, signal)).id;
  return body;
}

const taskCreateCommand: Command = {
  name: "task create",
  summary: "Create a task in the project",
  positionals: [{ name: "title", description: "The task's title", required: true, variadic: true }],
  options: { profile: profileOption, project: projectOption, ...fieldOptions },
  async run(context) {
    const session = serverSession(context);
    const projectId = await sessionProject(session);
    const body = await taskBody(context, session, async () => projectId);
    body.title = context.args.title ?? "";
    const task = await createTask(session.api, projectId, body, context.signal);
    return { data: task, text: `Created ${plain(task.taskKey ?? task.id)}: ${plain(task.title)}` };
  },
};

const taskUpdateCommand: Command = {
  name: "task update",
  summary: "Change a task's fields; only the options given are changed",
  positionals: [taskOption],
  options: {
    profile: profileOption,
    project: projectOption,
    title: { type: "string", valueName: "title", description: "The new title" },
    ...fieldOptions,
    progress: { type: "string", valueName: "percent", description: "The progress, 0 to 100" },
  },
  async run(context) {
    const session = serverSession(context);
    const { signal } = context;
    const task = await findTask(session, context.args.task ?? "", signal);
    const body = await taskBody(context, session, async () => task.projectId);
    const progress = stringOption(context, "progress");
    if (progress !== undefined) {
      if (!/^[0-9]{1,3}$/.test(progress))
        throw new CliError("invalid_argument", "--progress: a whole number, 0 to 100.");
      body.progress = Number(progress);
    }
    if (!Object.keys(body).length) {
      throw new CliError("missing_argument", "Nothing to change: give at least one option, for example --status.");
    }
    const changed = await updateTask(session.api, task.id, { ...body, expectedVersion: task.version }, signal);
    return { data: changed, text: `Updated ${plain(changed.taskKey ?? changed.id)}: ${plain(changed.title)}` };
  },
};

export const taskCommands: readonly Command[] = [
  taskListCommand,
  taskViewCommand,
  taskCreateCommand,
  taskUpdateCommand,
];
