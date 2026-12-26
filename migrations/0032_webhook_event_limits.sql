-- A generic webhook endpoint keeps a bounded number of events (docs/limits.md): its newest are found by this index,
-- and the oldest past the limit deleted.
CREATE INDEX IF NOT EXISTS idx_webhook_events_endpoint ON webhook_events (endpoint_id, created_at);
