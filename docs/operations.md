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

## Monitoring

What a monitor or a control plane can read from an instance, without reading its content.

### Endpoints

| Endpoint                      | Who                                                                                                                  | Answers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/health/live`        | anyone                                                                                                               | `200 {"ok":true}` while the Worker runs. Reads nothing: use it for liveness.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `GET /api/health/ready`       | anyone                                                                                                               | `200` when ready, `503` otherwise, with states only: `database` (`ok`, `missing`, `unreachable`), `schema` (`ok`, `behind`, `ahead`, `unknown`), `bindings` (`ok`, `missing`: a managed instance needs `FILES` and `PROJECTFLARE_QUEUE`), `auth` (`ok`, `not_configured`, `not_provisioned`). `ahead` (a newer release's migrations) still counts as ready: migrations only add.                                                                                                                              |
| `GET /api/health`             | anyone                                                                                                               | Unchanged: build, version and latest migration, for `scripts/cloudflare/verify.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `GET /api/system/diagnostics` | the installation's admins; in managed mode also the control plane with `Authorization: Bearer <PROVISIONING_SECRET>` | Versions (version, build, release, commit, channel), auth mode and managed status, the kind of database (`d1` or `postgresql`), readiness, migration latest/expected, bindings, `telemetry` (`none` or `version-report`), and counts of background work: outbox pending/retrying and the oldest pending time, automation runs running/stalled/failed in the last day, queue failures retrying/dead, failed webhook events and recurrence runs, audit failures in the last day by action, and the last update. |

A managed instance that is not configured or not provisioned is never ready. Without a database no instance is ready,
in development mode neither: it reports `database: "missing"`, and every request but the health is refused with
`503 database_required`.

Nothing here contains task titles, descriptions, comments, wiki text, emails, tokens, secrets or request bodies.
Telemetry is off by default, and the diagnostics report says what really leaves the installation on its own:
`"telemetry": "none"`, or `"telemetry": "version-report"` only while an admin's yes to the
[version report](#version-report) stands and a report can be sent (a destination is configured and the report is
not forced off). The daily check for a new release ([updates.md](./updates.md#what-the-check-reads-and-keeps)) only
reads from GitHub and carries nothing about the installation. Platform usage (requests, CPU, D1, R2, Queue) is the
control plane's to read from Cloudflare's own analytics; an instance never holds credentials of the account that
runs it.

### Sharing diagnostics

For a bug report or a question, an admin of the installation opens **Settings → System → Diagnostics**, presses
**Show diagnostics**, reads what is shown, and presses **Copy diagnostics**. The text is the answer of
`GET /api/system/diagnostics`, cut down in the browser to the fields listed above: versions, the kind of database,
states, migration and action names, counts and times. It holds no IP address, URL, email, name of a person or
organization, token, Cloudflare account or resource id, task or wiki content, raw error or request body.

Nothing is sent, published or uploaded by the app: the admin pastes the text where they choose, for example into the
optional **Diagnostics** field of the [bug report form](https://github.com/myzkey/projectflare/issues/new/choose).
That form also asks for the version (or `unknown`), the database, how the installation was deployed, the steps and the
expected and actual results; it needs no admin rights and no diagnostics. Issues are public: paste no secrets and no
business data. Someone who is not an admin of the installation is told so in the panel: the endpoint refuses them
(`403`).

### Version report

Until v0.0.5 this page said that no telemetry is sent anywhere and that no setting turns sending on. That changes
with the release that follows it, and this section is the whole of the change: **off by default; when an admin of
the installation opts in and a destination is configured, exactly six fields are sent about once a day; and it can
be stopped at any time.** Nothing else is sent, before or after.

**Why.** A self-hosted installation runs in its owner's Cloudflare account, so the maintainer cannot see which
versions are still in use. The report answers only that, for decisions about support, migrations and security
fixes.

**Off until someone says yes.** A new installation is off, and so is every installation that existed before: the
migration writes nothing, and no record means off. Only an admin of the installation (an owner or admin of its
organization) can switch it on, in **Settings → System → Version report**, which has a switch of its own, apart from
the update check. Before the switch is used the panel shows what is sent (the very body of this installation), the
destination, how often, how long the receiver keeps it and how to stop. On a new installation the first owner is
asked the same in the walk-through ([onboarding.md](./onboarding.md)), with "Do not send" selected; going on without
choosing leaves it off. A yes is taken only while a report can really be sent, so that what is agreed to is what was
shown: without a destination, with the report forced off, or on a Worker that cannot report, the switch stays off
(`409 version_report_unavailable`) and the walk-through does not ask. A no is always taken. Each change is written
to the audit log (`system.version_report.enable`, `.disable`, `.renew_id`). While the report is off nothing is sent,
nothing is retried, and before the first yes no id exists. The same is available as `GET` and `PUT
/api/system/version-report` (`{ "enabled": true | false }`).

**What is sent.** The body of `POST` to the destination is exactly this, the
[instance ping](contracts/README.md#instance-ping) contract, and the panel shows the very body of this installation
before anything is sent:

```json
{
  "schemaVersion": 1,
  "instanceId": "3f2b8c1e-5d47-4a9b-8e6f-0c1d2a3b4c5d",
  "version": "0.0.6",
  "build": "3f2a9c1d0e4b",
  "database": "d1",
  "releaseChannel": "stable"
}
```

- `instanceId` is a random UUID made on the first yes, by the platform's random generator. It is derived from
  nothing: no user, organization, Cloudflare account, host name or resource id. It is the same on every isolate and
  after every deploy.
- `version` and `build` are what the running Worker reports in `/api/health` (a release `v0.0.6` is sent as `0.0.6`;
  a build between releases, `0.0.6+3f2a9c1d0e4b`, as `0.0.6` with its build id). `database` is `d1` or `postgresql`,
  never a name or an address. `releaseChannel` is `UPDATE_CHANNEL`.
- The only header the Worker sets is `content-type`. No diagnostics, counts, names, emails, URLs or free text are
  sent, and the diagnostics report above is never sent to anyone by the app.
- A Worker that cannot fill the six fields as the contract wants them does not report at all: no 12-character build
  id (a deploy that did not go through the deploy script), a pre-release version, or an unknown channel.

**Where.** Only to the address in the variable `VERSION_REPORT_URL`: a plain `https://` address without user,
password, query or fragment. **There is no built-in address**: until the official receiver's address is published
and you set it, nothing can be sent, whatever was chosen in the app, and the overview says so
(`"blockedBy": "no_destination"`). A redirect is never followed, so the body does not go anywhere else.

**When.** About once every 24 hours, on the hourly cron the Worker already has. The first report after a yes is due
at a random moment of the following 24 hours, each later one 24 hours after the last, give or take three, and the
run that sends waits up to five more minutes first, so installations do not report at the same time. The time the
next report is due is stored in the database (`instance_version_report`) and the run that sends takes it first:
more requests, users, isolates or cron runs never mean more reports. The receiver gets five seconds to answer.

| Answer                       | What happens                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------ |
| `2xx` (`204`)                | Received. The next report is due a day later.                                              |
| `400`, `405`, `413`, any 4xx | Refused: the same body is not sent again. The next report is the next day's.               |
| `3xx`                        | Not followed, and handled like a refusal.                                                  |
| `429`                        | One more try after `Retry-After` (at least 60 seconds), at the next cron run; then as 503. |
| `5xx`, no answer, timeout    | Tried again after 1 hour, then 2, 4, 8 and 16 hours, then once a day.                      |

A failure is stored with the record (`lastResult`) and changes nothing else: the app, the API, MCP and the update
check work the same with the receiver down, unreachable or blocked by a firewall.

**What the receiver keeps.** One row per `instanceId` with these fields and the times it first and last heard from
it. It reads no IP address and no header, and its request logs are off. A row is deleted 60 days after its last
report; the receiver's database (Cloudflare D1) can restore deleted rows for up to 30 more days (Time Travel), after
which they are gone. The reports are self-declared and unverified: they are no register of installations.

**How to stop it.** Any of these, at any time:

- An admin switches it off in **Settings → System → Version report**. Nothing more is sent from that moment, a
  pending retry included.
- Set the variable `VERSION_REPORT` to `off` (in `wrangler.toml` `[vars]` or in the dashboard). It wins over the
  choice in the app, and the app cannot switch the report on while it is set.
- Remove `VERSION_REPORT_URL`.

`UPDATE_CHECK=off` is a separate switch ([updates.md](./updates.md#switching-the-check-off)): either can be off
without the other, and with `UPDATE_CHECK=off`, `VERSION_REPORT=off` (or no yes) the Worker makes no outbound
request of its own at all.

**The id.** Switching the report off keeps the id, so that switching it on again is the same installation and not a
second one. **Make a new id** in the panel (`POST /api/system/version-report/instance-id`) replaces it with a new
random id; the old id's row at the receiver then ends with its 60 days. A backup does not contain the choice or the id, so an installation restored
from a backup starts off and, after a yes, with an id of its own. A copy of the database itself (a D1 export, a
PostgreSQL dump) does carry both: after cloning an installation that way, ask for a new id on the copy or switch
its report off.

**Managed instances** never send this report: their control plane knows them already, through provisioning.

### Finding a failure

Every `/api` and `/mcp` answer carries `x-request-id` (Cloudflare's ray id, or a new id), and an internal error also
returns it as `requestId`. Errors are logged as one JSON line:

```json
{
  "event": "request_failed",
  "requestId": "…",
  "method": "POST",
  "route": "POST /api/projects/:projectId/tasks",
  "status": 500,
  "error": "Error"
}
```

followed by the error itself. Search the Worker's logs (Workers Logs or `wrangler tail`) for the id. Refused
requests answer a JSON error code (`{ "error": "…" }`):

| Kind       | Codes                                                                                                                  | Status        |
| ---------- | ---------------------------------------------------------------------------------------------------------------------- | ------------- |
| Sign-in    | `unauthenticated`, `access_not_configured`, `auth_not_configured`, `instance_not_provisioned`, `identity_email_in_use` | 401, 403, 503 |
| Permission | `forbidden`, `not_found` (a resource the caller may not see)                                                           | 403, 404      |
| Input      | `invalid_*`, `*_required`, `*_too_long`, `unsupported_media_type`, `request_too_large`                                 | 400, 413, 415 |
| Limits     | `rate_limited`                                                                                                         | 429           |
| Setup      | `database_required`, `database_not_ready`                                                                              | 503           |
| Internal   | `internal_error` (with `requestId`)                                                                                    | 500           |

Background work records its own failures: automation runs (`error`), webhook events (`status = 'failed'`), queue
failures (`queue_failures`, see "Failed Queue Messages"), recurrence runs and the outbox (`last_error`). The audit log
records each change with an operation id (`operation_id`), which `task_events` share.

### After recovering

1. `GET /api/health/ready` answers 200 (and `schema` is `ok` or `ahead`).
2. `GET /api/system/diagnostics`: `work.outbox.pending` falls back towards 0, `work.automations.stalled` is 0, and
   `work.queue.dead` has been looked at (retry or drop, as in "Failed Queue Messages").
3. A sign-in works, and a change shows up in the project's history.
