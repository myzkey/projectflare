-- Work that follows a saved task change (issue #55): automations, the assignee's inbox, plugin hooks and the
-- project notification. A row is written in the same batch (transaction) as the change, so the work is neither lost
-- when sending it fails nor done for a change that was not saved. Additive only.
-- dispatched_at: sent to the queue (or, without one, handled). processed_at: its work done, once; lease_until: held
-- by the worker doing it. Rows not dispatched by available_at are sent again by the cron; processed rows are deleted
-- after 7 days.
CREATE TABLE IF NOT EXISTS outbox_messages (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  available_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  dispatched_at TEXT,
  processed_at TEXT,
  lease_until TEXT,
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS idx_outbox_messages_pending ON outbox_messages (dispatched_at, available_at);
CREATE INDEX IF NOT EXISTS idx_outbox_messages_processed ON outbox_messages (processed_at);
