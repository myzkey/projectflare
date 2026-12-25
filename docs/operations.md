# Operations

## Checking A Deployment

`GET /api/health` is public and answers:

```json
{
  "ok": true,
  "service": "projectflare",
  "version": "0.0.1+3f2a9c1d0e4b",
  "build": "3f2a9c1d0e4b",
  "channel": "stable",
  "deployedAt": "2026-12-01T03:24:00Z",
  "authMode": "access",
  "access": "jwt",
  "bindings": { "db": true, "files": true, "queue": true },
  "migration": { "latest": "0008_wiki_revisions.sql" }
}
```

It answers `503` with `"error": "database_not_ready"` when D1 cannot be read.

`pnpm verify:deployment <url> [build]` runs the same check as the deploy: healthy, the expected build, and the newest migration in `migrations/`.

Behind Cloudflare Access, `/api/health` answers with Access's sign-in page to anyone outside, the deploy script included. The deploy then checks through the Cloudflare API instead: the version it deployed is the one live (`wrangler deployments status`), and D1 has no migration left to apply.

Updates from the app (see [updates.md](updates.md)) are kept in `system_updates`, and every checked deployment in `system_deployments` (release tag, commit, Worker version).

## When A Deploy Fails

Deploys run in this order: resources → migrations → Worker → check. Each step stops the build when it fails.

| Failed step | State                                                                             | What to do                                                                                         |
| ----------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Resources   | Nothing changed.                                                                  | Check the build token's permissions and the `PROJECTFLARE_*` names.                                |
| Migrations  | The old Worker still runs; some migrations may be applied.                        | Fix the cause and redeploy. D1 applies each migration in a transaction and skips the applied ones. |
| Deploy      | New schema, old Worker. Migrations are additive, so the old Worker keeps working. | Redeploy.                                                                                          |
| Check       | The new Worker is live but unhealthy or not yet everywhere.                       | See the build log. If the app is broken, roll back the Worker (below).                             |

To roll back the Worker code: **Workers → your Worker → Deployments → Rollback**, or `wrangler rollback`. The database is not rolled back: migrations only add tables and columns, so an older Worker still runs on it. Fix forward with a new commit.

Migrations must therefore stay additive: add tables, columns and indexes; never drop or rename in the same release that stops using them.

## Failed Queue Messages

The consumer handles each message on its own. A message that fails is retried by itself, with a delay that grows up to 5 minutes, and the rest of the batch is acknowledged. Each failure is recorded in `queue_failures`: the message id, its type, the id it acts on, the body, the latest error and the attempt count. A message of a type this Worker does not know, such as one sent by a newer version before a rollback, fails the same way; it is not dropped.

After 5 retries, a message goes to the dead-letter queue: the events queue's name with `-dlq` (default `projectflare-events-dlq`). Its consumer sets `dead_at` on the message's row, or adds a row when the message arrives under another id. Messages that used up their retries:

```sql
SELECT message_id, message_type, target_id, error, attempts, dead_at, body_json
FROM queue_failures WHERE dead_at IS NOT NULL ORDER BY dead_at DESC;
```

A failed automation run can be run again from **Settings → Automations → Recent runs** (Retry), or with `POST /api/projects/:projectId/automation-runs/:runId/retry` (project admins, the same as editing rules). The run continues from its saved actions: those that finished are skipped, and a webhook keeps its idempotency key.

`pnpm deploy:cloudflare` creates the dead-letter queue if it is missing. **A repository made by the Deploy button** must copy the queue consumer changes from `wrangler.toml` by hand (the `dead_letter_queue` line and the second `[[queues.consumers]]`), because automatic updates do not change `wrangler.toml`. Without them the app still works, but a message that uses up its retries is dropped.
