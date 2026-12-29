import { CliError } from "../application/errors.ts";
import {
  listStatuses,
  readMe,
  readProject,
  readTask,
  readTaskByKey,
  readTaskList,
  type Task,
  type TaskStatus,
} from "../application/server-data.ts";
import { parseTaskArgument } from "../application/values.ts";
import type { Command } from "./command.ts";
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

const taskOption = {
  name: "task",
  description: "The task: its key (PRO-12), its number in the project (12) or its id",
  required: true,
} as const;

/** The task a command line names: by id, by key in the token's organization, or by number in the project. */
async function findTask(session: ServerSession, input: string, signal: AbortSignal): Promise<Task> {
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

export const taskCommands: readonly Command[] = [taskListCommand, taskViewCommand];
