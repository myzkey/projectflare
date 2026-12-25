import type { ProjectReport, ReportTask } from "@/shared/api";

/** The words and formats the Markdown is written with: the page's own, so both say the same. */
export type ReportMarkdownText = {
  heading: string;
  /** The period, e.g. "12/21（月）〜 12/27（日）". */
  period: string;
  summary: string;
  created: string;
  completed: string;
  overdue: string;
  rework: string;
  leadTime: string;
  cycleTime: string;
  completedTasks: string;
  overdueTasks: string;
  upcomingTasks: string;
  transitions: string;
  none: string;
  status(id: string): string;
  duration(hours: number | null): string;
  /** A due date, e.g. "12/24（木）". */
  day(value: string): string;
  /** "due {{date}}" */
  due(date: string): string;
};

/** Markdown keeps a title's own characters as text, not as formatting. */
const escape = (text: string) => text.replace(/([\\`*_[\]<>#|])/g, "\\$1");

function taskLine(task: ReportTask, text: ReportMarkdownText, extra?: string) {
  const parts = [
    `${task.task_key ? `${task.task_key} ` : ""}${escape(task.title)}`,
    task.assignee_name ? escape(task.assignee_name) : null,
    extra ?? null,
  ].filter(Boolean);
  return `- ${parts.join(" — ")}`;
}

function list(title: string, lines: string[], text: ReportMarkdownText) {
  return [`## ${title}`, "", ...(lines.length ? lines : [text.none]), ""];
}

/** The report as Markdown, for a weekly or monthly note: the same numbers and lists as the page. */
export function reportMarkdown(
  report: ProjectReport,
  split: { overdue: ReportTask[]; upcoming: ReportTask[] },
  text: ReportMarkdownText,
) {
  return [
    `# ${escape(text.heading)}`,
    "",
    text.period,
    "",
    `## ${text.summary}`,
    "",
    `- ${text.created}: ${report.created.length}`,
    `- ${text.completed}: ${report.completed.length}`,
    `- ${text.overdue}: ${split.overdue.length}`,
    `- ${text.rework}: ${report.flow.rework_count}`,
    `- ${text.leadTime}: ${text.duration(report.flow.median_lead_time_hours)}`,
    `- ${text.cycleTime}: ${text.duration(report.flow.median_cycle_time_hours)}`,
    "",
    ...list(
      text.completedTasks,
      report.completed.map((task) => taskLine(task, text)),
      text,
    ),
    ...list(
      text.overdueTasks,
      split.overdue.map((task) => taskLine(task, text, text.due(text.day(task.due_on as string)))),
      text,
    ),
    ...list(
      text.upcomingTasks,
      split.upcoming.map((task) => taskLine(task, text, text.due(text.day(task.due_on as string)))),
      text,
    ),
    ...list(
      text.transitions,
      report.transitions.map((item) => `- ${escape(text.status(item.status))}: ${item.count}`),
      text,
    ),
  ]
    .join("\n")
    .trimEnd()
    .concat("\n");
}
