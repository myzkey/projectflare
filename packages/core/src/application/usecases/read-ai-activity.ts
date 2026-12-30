import { type AiActivity, type AiSession, parseAiSessionFilter } from "../../domain/ai-activity";
import { ApplicationError } from "../../domain/errors";
import { encodeCursor, newestFirstCursorKey, type SearchPage } from "../../domain/task-query";
import { listLimit } from "../../domain/values";
import type { AiActivityRepository } from "../../ports/ai-activity";

type Ports = { aiActivity: AiActivityRepository };

/** Pages hold 50 unless `limit` asks for 1 to 200. */
const pageLimit = (limit: unknown) => listLimit(limit, 50, 200);

function page<T>(found: T[], limit: number, key: (item: T) => { createdAt: string; id: string }): SearchPage<T> {
  const items = found.slice(0, limit);
  const last = items.at(-1);
  const hasMore = found.length > limit && last !== undefined;
  return { items, hasMore, nextCursor: hasMore ? encodeCursor(key(last)) : null };
}

/**
 * A project's AI sessions, the latest started first, by person, state, tool and start. The caller has checked that
 * the actor may read the project (`aiActivity.read`). Turning sharing off keeps them readable.
 */
export async function listAiSessionsUseCase(
  projectId: string,
  query: Record<string, unknown>,
  ports: Ports,
): Promise<SearchPage<AiSession>> {
  const limit = pageLimit(query.limit);
  const cursor = newestFirstCursorKey(query.cursor);
  const found = await ports.aiActivity.listSessions(projectId, {
    ...parseAiSessionFilter(query),
    limit: limit + 1,
    before: cursor && { startedAt: cursor.createdAt, id: cursor.id },
  });
  return page(found, limit, (session) => ({ createdAt: session.startedAt, id: session.id }));
}

/** A session's activities, the latest ended first: 404 unless the session is the project's. */
export async function listAiActivitiesUseCase(
  input: { projectId: string; sessionId: string; limit?: unknown; cursor?: unknown },
  ports: Ports,
): Promise<{ session: AiSession; page: SearchPage<AiActivity> }> {
  const session = await ports.aiActivity.getSession(input.sessionId);
  if (!session || session.projectId !== input.projectId) throw new ApplicationError("ai_session_not_found", 404);
  const limit = pageLimit(input.limit);
  const cursor = newestFirstCursorKey(input.cursor);
  const found = await ports.aiActivity.listActivities(session.id, {
    limit: limit + 1,
    before: cursor && { endedAt: cursor.createdAt, id: cursor.id },
  });
  return { session, page: page(found, limit, (activity) => ({ createdAt: activity.endedAt, id: activity.id })) };
}
