-- As migrations/0034_github_webhook_secrets.sql (docs/security.md).
ALTER TABLE github_integrations ADD COLUMN IF NOT EXISTS webhook_secret_nonce TEXT;
ALTER TABLE github_integrations ADD COLUMN IF NOT EXISTS webhook_secret_created_at TEXT;
