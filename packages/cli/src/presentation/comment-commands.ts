import { CliError } from "../application/errors.ts";
import { createTaskComment, listTaskComments, type TaskComment } from "../application/server-data.ts";
import type { Command } from "./command.ts";
import { profileOption, projectOption, serverSession, stringOption } from "./server.ts";
import { plain } from "./table.ts";
import { findTask, taskOption } from "./task-commands.ts";

/** `projectflare comment ...`: a task's comments (docs/cli.md#comment-list), the task named as for `task view`. */

function formatComment(comment: TaskComment): string {
  const author = plain(comment.authorName ?? comment.authorUserId ?? "(unknown)");
  const edited = comment.updatedAt && comment.updatedAt !== comment.createdAt ? " (edited)" : "";
  const body = typeof comment.body === "string" ? comment.body : "";
  const lines = body.split(/\r?\n/).map((line) => `  ${plain(line.replaceAll("\t", "    "))}`.trimEnd());
  return [`${author}  ${plain(comment.createdAt)}${edited}`, ...lines].join("\n");
}

const commentListCommand: Command = {
  name: "comment list",
  summary: "Show a task's latest comments, oldest of them first",
  positionals: [taskOption],
  options: {
    profile: profileOption,
    project: projectOption,
    limit: { type: "string", valueName: "n", description: "How many of the latest comments, 1 to 1000 (default 20)" },
  },
  async run(context) {
    const limitInput = stringOption(context, "limit") ?? "20";
    if (!/^[0-9]{1,4}$/.test(limitInput) || Number(limitInput) < 1 || Number(limitInput) > 1_000) {
      throw new CliError("invalid_argument", "--limit: a whole number, 1 to 1000.");
    }
    const session = serverSession(context);
    const { signal } = context;
    const task = await findTask(session, context.args.task ?? "", signal);
    const page = await listTaskComments(session.api, task.id, { maxItems: Number(limitInput), signal });
    const shown = [...page.comments].reverse().map(formatComment);
    const name = plain(task.taskKey ?? task.id);
    const text = shown.length
      ? [
          ...(page.truncated ? [`Older comments are not shown; --limit takes up to 1000.`, ""] : []),
          shown.join("\n\n"),
        ].join("\n")
      : `No comments on ${name}.`;
    return { data: { task: { id: task.id, taskKey: task.taskKey ?? null }, ...page }, text };
  },
};

const commentAddCommand: Command = {
  name: "comment add",
  summary: "Comment on a task; the text from the arguments, or from stdin",
  positionals: [
    taskOption,
    { name: "text", description: "The comment (Markdown); '-' or none reads stdin", variadic: true },
  ],
  options: { profile: profileOption, project: projectOption },
  async run(context) {
    const { signal, ports } = context;
    let text = context.args.text;
    if (text === undefined || text === "-") {
      if (ports.io.stdinIsTTY) {
        throw new CliError("missing_argument", "No comment: give its text, or pipe it in ('-' reads stdin).");
      }
      text = await ports.input.readStdin(signal);
    }
    if (!text.trim()) throw new CliError("missing_argument", "The comment is empty.");
    const session = serverSession(context);
    const task = await findTask(session, context.args.task ?? "", signal);
    const comment = await createTaskComment(session.api, task.id, text, signal);
    return { data: comment, text: `Commented on ${plain(task.taskKey ?? task.id)}.` };
  },
};

export const commentCommands: readonly Command[] = [commentListCommand, commentAddCommand];
