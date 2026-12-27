import { listAutomationRunsUseCase } from "@projectflare/core/application/usecases/manage-automations";
import { maskedActions } from "@projectflare/core/domain/automation";
import { ApplicationError } from "@projectflare/core/domain/errors";
import {
  deleteAutomationRuleUseCase,
  listTaskHistoryUseCase,
  projectMetricsUseCase,
  projectReportUseCase,
  saveAutomationRuleUseCase,
} from "@projectflare/core/application/usecases/task-history";
import { createD1AutomationRepository } from "../../infrastructure/database/repositories/automation-repository";
import { retryAutomationRun } from "../automation/automation-runner";
import {
  createD1AutomationRuleRepository,
  createD1TaskHistoryRepository,
} from "../../infrastructure/database/repositories/task-history-repository";
import { createD1TaskRepository } from "../../infrastructure/database/repositories/task-repository";
import type { Env } from "../../infrastructure/cloudflare/env";
import type { RouteHandlers } from "./api-route";
import { json } from "./responses";
import { hasDatabase } from "../../infrastructure/database/database";
import { systemClock } from "../../infrastructure/clock";
import { readJsonObject } from "./request-body";

function requireDatabase(env: Env) {
  if (!hasDatabase(env)) throw new ApplicationError("database_required", 503);
}

function automationPorts(env: Env) {
  const rules = createD1AutomationRuleRepository(env);
  return { rules, ids: { create: () => crypto.randomUUID() }, clock: systemClock };
}

/** Task history, flow metrics and automation rules. Authorization is done by the route table before this. */
export const historyRoutes = {
  "GET /api/tasks/:taskId/history": async ({ env, url, params }) => {
    requireDatabase(env);
    const query = { limit: Number(url.searchParams.get("limit")), before: url.searchParams.get("before") };
    return json(await listTaskHistoryUseCase({ taskId: params.taskId, ...query }, createD1TaskHistoryRepository(env)));
  },
  "GET /api/projects/:projectId/metrics": async ({ env, url, params }) => {
    requireDatabase(env);
    return json(
      await projectMetricsUseCase(
        { projectId: params.projectId, days: Number(url.searchParams.get("days")), now: systemClock.now() },
        createD1TaskHistoryRepository(env),
      ),
    );
  },
  "GET /api/projects/:projectId/report": async ({ env, url, params }) => {
    requireDatabase(env);
    const input = {
      projectId: params.projectId,
      from: url.searchParams.get("from"),
      to: url.searchParams.get("to"),
      now: systemClock.now(),
    };
    return json(
      await projectReportUseCase(input, {
        history: createD1TaskHistoryRepository(env),
        tasks: createD1TaskRepository(env),
      }),
    );
  },
  "GET /api/projects/:projectId/automations": async ({ env, access, params }) => {
    requireDatabase(env);
    const rules = await createD1AutomationRuleRepository(env).listRules(params.projectId);
    if ((await access.projectRole(params.projectId)) === "admin") return json(rules);
    return json(rules.map((rule) => ({ ...rule, actions: maskedActions(rule.actions) })));
  },
  "POST /api/projects/:projectId/automations": async ({ request, env, access, params }) => {
    requireDatabase(env);
    const body = await readJsonObject<Record<string, unknown>>(request);
    const input = { projectId: params.projectId, ruleId: null, userId: access.user.id, body };
    return json(await saveAutomationRuleUseCase(input, automationPorts(env)), 201);
  },
  "PATCH /api/projects/:projectId/automations/:ruleId": async ({ request, env, access, params }) => {
    requireDatabase(env);
    const body = await readJsonObject<Record<string, unknown>>(request);
    const input = { projectId: params.projectId, ruleId: params.ruleId, userId: access.user.id, body };
    return json(await saveAutomationRuleUseCase(input, automationPorts(env)));
  },
  "DELETE /api/projects/:projectId/automations/:ruleId": async ({ env, params }) => {
    requireDatabase(env);
    const input = { projectId: params.projectId, ruleId: params.ruleId };
    await deleteAutomationRuleUseCase(input, createD1AutomationRuleRepository(env));
    return json({ ok: true });
  },
  "GET /api/projects/:projectId/automation-runs": async ({ env, url, params }) => {
    requireDatabase(env);
    const input = { projectId: params.projectId, limit: url.searchParams.get("limit") };
    return json(await listAutomationRunsUseCase(input, createD1AutomationRepository(env)));
  },
  "POST /api/projects/:projectId/automation-runs/:runId/retry": async ({ env, params }) => {
    requireDatabase(env);
    return json(await retryAutomationRun(env, params.projectId, params.runId));
  },
} satisfies RouteHandlers;
