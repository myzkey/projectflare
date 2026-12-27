import {
  createRecurrenceUseCase,
  deleteRecurrenceUseCase,
  listRecurrenceRunsUseCase,
  listRecurrencesUseCase,
  pauseRecurrenceUseCase,
  recurrenceOfTaskUseCase,
  resumeRecurrenceUseCase,
  updateRecurrenceUseCase,
} from "@projectflare/core/application/usecases/manage-recurrences";
import { createRecurrenceUseCasePorts } from "../../infrastructure/adapters";
import type { RouteContext, RouteHandlers } from "./api-route";
import { readJsonObject } from "./request-body";
import { json } from "./responses";
import {
  presentRecurrence,
  presentRecurrenceRuns,
  presentRecurrences,
  presentTaskRecurrenceOrigin,
} from "../recurrence-presenter";

const ports = (context: RouteContext) => createRecurrenceUseCasePorts(context.env);
const target = ({ params }: RouteContext) => ({ projectId: params.projectId, recurrenceId: params.recurrenceId });

/**
 * A project's recurring tasks (docs/recurring-tasks.md). Viewers read them; editors and above change them
 * (`authorizeApiRoute` has already checked). Changes are written to the audit log (route-audit.ts).
 *
 *   GET    /api/projects/:projectId/recurrences                     the list, with each one's latest run
 *   POST   /api/projects/:projectId/recurrences                     { templateId, rule, timezone, ... }
 *   PATCH  /api/projects/:projectId/recurrences/:recurrenceId       the fields to change
 *   DELETE /api/projects/:projectId/recurrences/:recurrenceId       its runs too; the tasks it made stay
 *   POST   /api/projects/:projectId/recurrences/:recurrenceId/pause
 *   POST   /api/projects/:projectId/recurrences/:recurrenceId/resume
 *   GET    /api/projects/:projectId/recurrences/:recurrenceId/runs  the latest runs
 *   GET    /api/tasks/:taskId/recurrence                            the recurrence that made the task, or null
 */
export const recurrenceRoutes = {
  "GET /api/projects/:projectId/recurrences": async (context) =>
    json(presentRecurrences(await listRecurrencesUseCase(context.params.projectId, ports(context)))),
  "POST /api/projects/:projectId/recurrences": async (context) =>
    json(
      presentRecurrence(
        await createRecurrenceUseCase(
          {
            ...(await readJsonObject(context.request)),
            projectId: context.params.projectId,
            userId: context.access.user.id,
          },
          ports(context),
        ),
      ),
      201,
    ),
  "PATCH /api/projects/:projectId/recurrences/:recurrenceId": async (context) =>
    json(
      presentRecurrence(
        await updateRecurrenceUseCase(
          { ...(await readJsonObject(context.request)), ...target(context) },
          ports(context),
        ),
      ),
    ),
  "DELETE /api/projects/:projectId/recurrences/:recurrenceId": async (context) => {
    await deleteRecurrenceUseCase(target(context), ports(context));
    return new Response(null, { status: 204 });
  },
  "POST /api/projects/:projectId/recurrences/:recurrenceId/pause": async (context) =>
    json(presentRecurrence(await pauseRecurrenceUseCase(target(context), ports(context)))),
  "POST /api/projects/:projectId/recurrences/:recurrenceId/resume": async (context) =>
    json(presentRecurrence(await resumeRecurrenceUseCase(target(context), ports(context)))),
  "GET /api/projects/:projectId/recurrences/:recurrenceId/runs": async (context) =>
    json(presentRecurrenceRuns(await listRecurrenceRunsUseCase(target(context), ports(context)))),
  "GET /api/tasks/:taskId/recurrence": async (context) =>
    json(presentTaskRecurrenceOrigin(await recurrenceOfTaskUseCase(context.params.taskId, ports(context)))),
} satisfies RouteHandlers;
