-- As migrations/0032_webhook_event_limits.sql (docs/limits.md).
CREATE INDEX IF NOT EXISTS idx_webhook_events_endpoint ON webhook_events (endpoint_id, created_at);
