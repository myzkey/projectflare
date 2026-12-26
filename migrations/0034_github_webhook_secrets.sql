-- An organization's own GitHub webhook URL (/api/webhooks/github/<integration id>) and secret (docs/security.md).
-- The secret is not stored: it is derived from GITHUB_WEBHOOK_SECRET and this random value; a new value rotates it.
-- Additive only.
ALTER TABLE github_integrations ADD COLUMN webhook_secret_nonce TEXT;
ALTER TABLE github_integrations ADD COLUMN webhook_secret_created_at TEXT;
