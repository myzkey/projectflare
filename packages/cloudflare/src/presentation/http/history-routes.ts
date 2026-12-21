import { ApplicationError } from "../../../../core/src/domain/errors";
import {
  deleteAutomationRuleUseCase,
  listTaskHistoryUseCase,
  projectMetricsUseCase,
  saveAutomationRuleUseCase,
} from "../../../../core/src/application/usecases/task-history";
import { createD1AutomationRepository } from "../../infrastructure/database/repositories/automation-repository";
import {
  createD1AutomationRuleRepository,
  createD1TaskHistoryRepository,
} from "../../infrastructure/database/repositories/task-history-repository";
import type { Env } from "../../infrastructure/cloudflare/env";
import type { RequestAccess } from "./access-control";
import { json } from "./responses";
import { hasDatabase } from "../../infrastructure/database/database";

/** Task history, flow metrics and automation rules. Authorization is done by the route table before this. */
export async function routeHistory(request: Request, env: Env, path: string, access: RequestAccess) {
  if (!/\/(history|metrics|automations|automation-runs)(\/|$)/.test(path)) return null;
  if (!hasDatabase(env)) throw new ApplicationError("database_required", 503);
  const url = new URL(request.url);
  const id = (match: RegExpMatchArray, index = 1) => decodeURIComponent(match[index] as string);

  const history = path.match(/^\/api\/tasks\/([^/]+)\/history$/);
  if (history && request.method === "GET") {
    return json(
      await listTaskHistoryUseCase(
        { taskId: id(history), limit: Number(url.searchParams.get("limit")), before: url.searchParams.get("before") },
        createD1TaskHistoryRepository(env),
      ),
    );
  }

  const metrics = path.match(/^\/api\/projects\/([^/]+)\/metrics$/);
  if (metrics && request.method === "GET") {
    return json(
      await projectMetricsUseCase(
        { projectId: id(metrics), days: Number(url.searchParams.get("days")), now: new Date().toISOString() },
        createD1TaskHistoryRepository(env),
      ),
    );
  }

  const rules = createD1AutomationRuleRepository(env);
  const ports = { rules, ids: { create: () => crypto.randomUUID() } };
  const list = path.match(/^\/api\/projects\/([^/]+)\/automations$/);
  if (list) {
    if (request.method === "GET") return json(await rules.listRules(id(list)));
    if (request.method === "POST") {
      const body = await request.json<Record<string, unknown>>();
      return json(
        await saveAutomationRuleUseCase({ projectId: id(list), ruleId: null, userId: access.user.id, body }, ports),
        201,
      );
    }
  }
  const one = path.match(/^\/api\/projects\/([^/]+)\/automations\/([^/]+)$/);
  if (one) {
    if (request.method === "PATCH") {
      const body = await request.json<Record<string, unknown>>();
      return json(
        await saveAutomationRuleUseCase(
          { projectId: id(one), ruleId: id(one, 2), userId: access.user.id, body },
          ports,
        ),
      );
    }
    if (request.method === "DELETE") {
      await deleteAutomationRuleUseCase({ projectId: id(one), ruleId: id(one, 2) }, rules);
      return json({ ok: true });
    }
  }
  const runs = path.match(/^\/api\/projects\/([^/]+)\/automation-runs$/);
  if (runs && request.method === "GET") {
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 50, 1), 200);
    return json(await createD1AutomationRepository(env).listRuns(id(runs), limit));
  }
  return null;
}
