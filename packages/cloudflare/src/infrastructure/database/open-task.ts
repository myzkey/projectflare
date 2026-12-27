import { sql } from "kysely";

/**
 * Core's `isOpenTask` (domain/task) in SQL, the same on D1 and PostgreSQL: for a query over `tasks` whose status is
 * joined as `s` with a LEFT JOIN on (project_id, id), so that a task whose status is no longer defined is kept and
 * counts as open. Every query that lists or counts open tasks uses this, and nothing else.
 */
export const openTaskCondition = sql<boolean>`(s.id IS NULL OR (s.is_done = 0 AND s.is_archived = 0))`;
