import { canOpenProject } from "../../domain/access";
import { type AutomationRule, maskedActions, validateAutomationRule } from "../../domain/automation";
import { ApplicationError } from "../../domain/errors";
import {
  buildProjectReport,
  checkReportDueBefore,
  checkReportPeriod,
  type ProjectReport,
  reportTaskQuery,
} from "../../domain/project-report";
import type { TaskStatusDefinition } from "../../domain/task";
import { compareTasksInBoardOrder } from "../../domain/task-query";
import { maxStatusChanges, projectFlowMetrics, type StatusChange } from "../../domain/task-metrics";
import { mergeTaskTimeline, type TaskTimelineItem } from "../../domain/task-timeline";
import type { TaskCollaborationRepository } from "../../ports/task-collaboration";
import type { AutomationRuleRepository } from "../../ports/automation";
import type { StatusChangeBound, TaskHistoryRepository } from "../../ports/task-history";
import type { Clock } from "../../ports/clock";
import type { Actor } from "./access-policy";
import { saveAutomationRule } from "./manage-automations";

const maxMetricsDays = 365;

export async function listTaskHistoryUseCase(
  input: { taskId: string; limit?: number; before?: string | null },
  history: TaskHistoryRepository,
) {
  const limit = Math.min(Math.max(Number(input.limit) || 50, 1), 200);
  return history.listTaskEvents(input.taskId, { limit, before: input.before ?? null });
}

/** Lead/cycle time, time per status, rework and daily throughput over the last `days` days. */
export async function projectMetricsUseCase(
  input: { projectId: string; days?: number; now: string },
  history: TaskHistoryRepository,
) {
  const days = Math.min(Math.max(Math.trunc(Number(input.days) || 30), 1), maxMetricsDays);
  const since = new Date(Date.parse(input.now) - days * 86_400_000).toISOString();
  const [tasks, read, statuses] = await Promise.all([
    history.listMetricsTasks(input.projectId, since),
    history.listStatusChanges(input.projectId, { since }, newest),
    history.listStatuses(input.projectId),
  ]);
  const { changes, truncated } = bounded(read, "newest");
  return { days, since, truncated, ...projectFlowMetrics(tasks, changes, statuses, input.now) };
}

// One more than is used, to tell whether there were more.
const newest: StatusChangeBound = { limit: maxStatusChanges + 1, keep: "newest" };
const oldest: StatusChangeBound = { limit: maxStatusChanges + 1, keep: "oldest" };

/** At most `maxStatusChanges` of what was read (oldest first), the newest or the oldest, and whether some were left. */
function bounded(read: StatusChange[], keep: StatusChangeBound["keep"]) {
  if (read.length <= maxStatusChanges) return { changes: read, truncated: false };
  return {
    changes: keep === "newest" ? read.slice(read.length - maxStatusChanges) : read.slice(0, maxStatusChanges),
    truncated: true,
  };
}

/**
 * What happened in a period [from, to): tasks created and completed, moves between statuses, open tasks with due
 * dates (only those due before `dueBefore` when given) and the flow metrics. Worked out from the history when read;
 * nothing is stored for it. Only the tasks the period's report can name are read (reportTaskQuery), not the project's
 * whole list.
 */
export async function projectReportUseCase(
  input: { projectId: string; from: unknown; to: unknown; dueBefore?: unknown; now: string },
  ports: {
    history: Pick<TaskHistoryRepository, "listStatusChanges" | "listReportTasks">;
    tasks: { listStatuses(projectId: string): Promise<TaskStatusDefinition[]> };
  },
): Promise<ProjectReport> {
  const period = checkReportPeriod(input.from, input.to);
  const dueBefore = checkReportDueBefore(input.dueBefore);
  const [inPeriod, later, { statuses, tasks }] = await Promise.all([
    ports.history.listStatusChanges(input.projectId, { since: period.from, until: period.to }, newest),
    // Only the first change of each task after the period matters: the oldest ones.
    ports.history.listStatusChanges(input.projectId, { since: period.to }, oldest),
    (async () => {
      // Which statuses are closed decides which tasks with due dates are read.
      const statuses = await ports.tasks.listStatuses(input.projectId);
      const query = reportTaskQuery({ ...period, statuses, dueBefore });
      return { statuses, tasks: await ports.history.listReportTasks(input.projectId, query) };
    })(),
  ]);
  const changes = bounded(inPeriod, "newest");
  const laterChanges = bounded(later, "oldest");
  // The board's order, as the project's list gives it: ties in the report's own orders keep it.
  const positions = new Map(statuses.map((status) => [status.id, status.position]));
  const ordered = tasks
    .map((task) => ({ task, order: { ...task, statusPosition: positions.get(task.status) ?? null } }))
    .sort((a, b) => compareTasksInBoardOrder(a.order, b.order))
    .map(({ task }) => task);
  return buildProjectReport({
    ...period,
    now: input.now,
    tasks: ordered,
    changes: changes.changes,
    laterChanges: laterChanges.changes,
    statuses,
    truncated: changes.truncated || laterChanges.truncated,
    dueBefore,
  });
}

/** Rules may only point at this project's statuses and members. */
async function checkRuleTargets(rule: AutomationRule, rules: AutomationRuleRepository) {
  for (const action of rule.actions) {
    if (action.type === "set_status" && !(await rules.statusExists(rule.projectId, action.status))) {
      throw new ApplicationError("task_status_not_found", 400);
    }
    // The same rule as assigning a task by hand: someone who can open the project (assignableUserIdUseCase).
    if (action.type === "assign" && action.userId) {
      const access = await rules.findProjectAccess(rule.projectId, action.userId);
      if (!access || !canOpenProject(access.workspaceRole, access.projectRole)) {
        throw new ApplicationError("assignee_not_project_member", 400);
      }
    }
  }
}

export async function saveAutomationRuleUseCase(
  input: { projectId: string; ruleId: string | null; userId: string; body: Record<string, unknown> },
  ports: { rules: AutomationRuleRepository; ids: { create(): string }; clock: Clock },
) {
  const rule: AutomationRule = {
    id: input.ruleId ?? `rule_${ports.ids.create()}`,
    projectId: input.projectId,
    ...validateAutomationRule(input.body),
  };
  await checkRuleTargets(rule, ports.rules);
  const saved = await saveAutomationRule(rule, input.userId, input.ruleId === null, ports.rules, ports.clock.now());
  if (!saved) throw new ApplicationError("automation_rule_not_found", 404);
  return rule;
}

/** The project's rules; what their actions send (addresses, texts) is shown to the project's admins only. */
export async function listAutomationRulesUseCase(
  input: { projectId: string },
  actor: Actor<"projectRole">,
  rules: Pick<AutomationRuleRepository, "listRules">,
): Promise<AutomationRule[]> {
  const list = await rules.listRules(input.projectId);
  if ((await actor.projectRole(input.projectId)) === "admin") return list;
  return list.map((rule) => ({ ...rule, actions: maskedActions(rule.actions) }));
}

export async function deleteAutomationRuleUseCase(
  input: { projectId: string; ruleId: string },
  rules: AutomationRuleRepository,
) {
  if (!(await rules.deleteRule(input.projectId, input.ruleId))) {
    throw new ApplicationError("automation_rule_not_found", 404);
  }
}

/**
 * A task's comments and recorded changes in one list, newest first: the newest `limit` (at most 200) of both.
 * `history` is null where changes are not recorded (no database).
 */
export async function taskTimelineUseCase(
  input: { taskId: string; limit?: number },
  ports: {
    comments: Pick<TaskCollaborationRepository, "listComments">;
    history: Pick<TaskHistoryRepository, "listTaskEvents"> | null;
  },
): Promise<TaskTimelineItem[]> {
  const limit = Math.min(Math.max(Number(input.limit) || 30, 1), 200);
  const [comments, events] = await Promise.all([
    ports.comments.listComments(input.taskId, { limit, before: null }),
    ports.history ? ports.history.listTaskEvents(input.taskId, { limit, before: null }) : [],
  ]);
  return mergeTaskTimeline(comments, events, limit);
}
