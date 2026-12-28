import { listAutomationRunsUseCase } from "@projectflare/core/application/usecases/manage-automations";
import {
  deleteAutomationRuleUseCase,
  listAutomationRulesUseCase,
  listTaskHistoryUseCase,
  projectMetricsUseCase,
  projectReportUseCase,
  saveAutomationRuleUseCase,
} from "@projectflare/core/application/usecases/task-history";
import { retryAutomationRun } from "../automation/automation-runner";
import {
  createAutomationRuleRepository,
  createD1AutomationRepository,
  createTaskHistoryRepository,
  createTaskUseCasePorts,
} from "../../infrastructure/adapters";
import type { Env } from "../../infrastructure/cloudflare/env";
import type { RouteHandlers } from "./api-route";
import { json } from "./responses";
import { systemClock } from "../../infrastructure/clock";
import { readJsonObject } from "./request-body";
import { requireStored } from "./request-guards";
import { presentProjectReport, presentTaskEvents } from "../task-history-presenter";
import { presentAutomationRule, presentAutomationRules, presentAutomationRuns } from "../automation-presenter";

/** The recorded changes: none in the demo (503). */
const history = (env: Env) => requireStored(createTaskHistoryRepository(env));
/** The automation rules (and their runs): none in the demo (503). */
const rules = (env: Env) => requireStored(createAutomationRuleRepository(env));

function automationPorts(env: Env) {
  return { rules: rules(env), ids: { create: () => crypto.randomUUID() }, clock: systemClock };
}

/** Task history, flow metrics and automation rules. Authorization is done by the route table before this. */
export const historyRoutes = {
  "GET /api/tasks/:taskId/history": async ({ env, url, params }) => {
    const recorded = history(env);
    const query = { limit: Number(url.searchParams.get("limit")), before: url.searchParams.get("before") };
    return json(presentTaskEvents(await listTaskHistoryUseCase({ taskId: params.taskId, ...query }, recorded)));
  },
  "GET /api/projects/:projectId/metrics": async ({ env, url, params }) => {
    const recorded = history(env);
    return json(
      await projectMetricsUseCase(
        { projectId: params.projectId, days: Number(url.searchParams.get("days")), now: systemClock.now() },
        recorded,
      ),
    );
  },
  "GET /api/projects/:projectId/report": async ({ env, url, params }) => {
    const recorded = history(env);
    const input = {
      projectId: params.projectId,
      from: url.searchParams.get("from"),
      to: url.searchParams.get("to"),
      dueBefore: url.searchParams.get("dueBefore"),
      now: systemClock.now(),
    };
    return json(
      presentProjectReport(
        await projectReportUseCase(input, {
          history: recorded,
          tasks: createTaskUseCasePorts(env).tasks,
        }),
      ),
    );
  },
  "GET /api/projects/:projectId/automations": async ({ env, access, params }) => {
    const stored = rules(env);
    const input = { projectId: params.projectId };
    return json(presentAutomationRules(await listAutomationRulesUseCase(input, access, stored)));
  },
  "POST /api/projects/:projectId/automations": async ({ request, env, access, params }) => {
    const ports = automationPorts(env);
    const body = await readJsonObject<Record<string, unknown>>(request);
    const input = { projectId: params.projectId, ruleId: null, userId: access.user.id, body };
    return json(presentAutomationRule(await saveAutomationRuleUseCase(input, ports)), 201);
  },
  "PATCH /api/projects/:projectId/automations/:ruleId": async ({ request, env, access, params }) => {
    const ports = automationPorts(env);
    const body = await readJsonObject<Record<string, unknown>>(request);
    const input = { projectId: params.projectId, ruleId: params.ruleId, userId: access.user.id, body };
    return json(presentAutomationRule(await saveAutomationRuleUseCase(input, ports)));
  },
  "DELETE /api/projects/:projectId/automations/:ruleId": async ({ env, params }) => {
    const stored = rules(env);
    const input = { projectId: params.projectId, ruleId: params.ruleId };
    await deleteAutomationRuleUseCase(input, stored);
    return json({ ok: true });
  },
  "GET /api/projects/:projectId/automation-runs": async ({ env, url, params }) => {
    rules(env);
    const input = { projectId: params.projectId, limit: url.searchParams.get("limit") };
    return json(presentAutomationRuns(await listAutomationRunsUseCase(input, createD1AutomationRepository(env))));
  },
  "POST /api/projects/:projectId/automation-runs/:runId/retry": async ({ env, params }) => {
    rules(env);
    return json(await retryAutomationRun(env, params.projectId, params.runId));
  },
} satisfies RouteHandlers;
