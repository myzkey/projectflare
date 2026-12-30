-- AI Activity's links to tasks (#99): an activity is linked to none, one or many tasks of its project, by hand. Which
-- task may be linked to which activity (the same project, an editor's link) is core's (domain/ai-activity.ts); the
-- database keeps one link per pair, and drops a link with its activity or its task. Additive only. As
-- migrations-postgres/0046_ai_activity_task_links.sql.
CREATE TABLE IF NOT EXISTS ai_activity_task_links (
  activity_id TEXT NOT NULL REFERENCES ai_activities(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  linked_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (activity_id, task_id)
);
-- A task's linked activities (its detail page).
CREATE INDEX IF NOT EXISTS ai_activity_task_links_task_idx ON ai_activity_task_links(task_id, activity_id);
