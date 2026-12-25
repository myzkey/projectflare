-- Saved views (issue #35): a task list, board or Gantt chart's filters, sort and grouping, named and kept.
-- owner_user_id NULL is a view shared with the project; otherwise it is that person's own. Additive only.
CREATE TABLE IF NOT EXISTS saved_views (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  owner_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  layout TEXT NOT NULL,
  state_json TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_saved_views_project_owner ON saved_views (project_id, owner_user_id, position);
