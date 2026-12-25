-- Webhook de-duplication and ordering (issue #56). Additive only.

-- The sender's id of an event (GitHub's X-GitHub-Delivery, a generic webhook's Idempotency-Key), unique within its
-- source and scope (a generic endpoint; "" for GitHub). Events without one (NULL) are not de-duplicated: NULLs are
-- distinct in a unique index, in SQLite and PostgreSQL alike. status: queued, processed, skipped or failed (error).
-- task_id: the task a generic webhook made, returned again for a repeat.
ALTER TABLE webhook_events ADD COLUMN external_id TEXT;
ALTER TABLE webhook_events ADD COLUMN scope TEXT NOT NULL DEFAULT '';
ALTER TABLE webhook_events ADD COLUMN error TEXT;
ALTER TABLE webhook_events ADD COLUMN task_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS ux_webhook_events_external ON webhook_events (source, scope, external_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_status ON webhook_events (status, created_at);

-- A comment synced from elsewhere ("github:<comment id>"): made once, then edited or deleted with its source.
ALTER TABLE task_comments ADD COLUMN external_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS ux_task_comments_external ON task_comments (task_id, external_id);

-- The task of a GitHub issue in a project: one, however many events arrive at once. A row without a task is a
-- claim while the task is being made. The issue's and its pull requests' last applied updated_at: an older event
-- does not undo a newer one. (A table of its own: tasks may already hold duplicate issue links.)
CREATE TABLE IF NOT EXISTS github_issue_links (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  issue_url TEXT NOT NULL,
  task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
  claimed_at TEXT NOT NULL,
  issue_updated_at TEXT,
  pull_request_updated_at TEXT,
  PRIMARY KEY (project_id, issue_url)
);
