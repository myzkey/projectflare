# AI Activity

What people do with AI tools in a project, shared by their own client: sessions of a tool (a Claude Code session)
and summaries of their work. It is kept apart from tasks, task history, notifications and the audit log, and needs
no task: a project without any task records it the same (#91).

This page is the data model and its rules (#93), who may report and read (#94), and the receiving contract and the
lists (#95). The Claude Code client is [ai-activity-client.md](ai-activity-client.md) (#96), and the page is
[below](#page) (#97), retention, deletion and export are [their own section](#retention-and-deletion) (#98), and links to tasks
[theirs](#links-to-tasks) (#99). What Claude Code can report is in
[ai-activity-claude-code-poc.md](ai-activity-claude-code-poc.md).

## Data

| Table           | Row                                                                                                                                               | Known by                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `ai_sessions`   | One run of a tool: `tool`, an optional `title`, `started_at` (the client's), `last_seen_at`, `reported_state`, `last_state_sequence`, `ended_at`. | `project_id`, `actor_user_id`, `client_session_id` |
| `ai_activities` | A stretch of a session's work: `started_at`, `ended_at`, `title`, `summary`, `outcome`, `kind`.                                                   | `session_id`, `client_activity_id`                 |

- The person (`actor_user_id`) comes from authentication, never from the report.
- The workspace is the project's; no other copy is kept. Deleting a project, a session or a user deletes its rows.
- No prompt, conversation, command, file content, diff, local path, credential or model log is stored: the tables
  have no column for them, and a report is parsed field by field.
- Titles and summaries are self-reported. The server keeps them; it does not vouch that the work happened.
- Indexes: `(project_id, last_seen_at, id)` for a project's sessions, last seen first, with or without a state;
  `(session_id, ended_at, id)` for a session's activities; the two unique keys above. Both lists page by keyset
  (docs/architecture.md, "Lists and pages").

## Access

| Who                                   | May                                                                                                                         |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| A project's viewers and up            | Read whether it shares AI Activity (`GET /api/projects/:id/ai-activity/settings`), and what was shared (**Reading** below). |
| A project's admins                    | Turn sharing on or off (`PUT …/ai-activity/settings` `{ "enabled": true }`), audited as `ai_activity.sharing.update`.       |
| A recording token, its user an editor | Report to a project the token names, while the project shares (`aiActivity.report`).                                        |
| A project's members                   | Delete their own sessions there (**Retention and deletion** below).                                                         |
| A project's admins, again             | Delete anyone's sessions there, and export what was shared with the project.                                                |
| A project's editors                   | Link its activities to its tasks, and remove links (**Links to tasks** below).                                              |

- **Sharing is off** until a project's admin turns it on: a project without a setting does not share. Off refuses
  new reports (`403 ai_activity_not_shared`) and keeps what was shared; deleting it is another operation (below).
- **A recording token** is an API token with purpose `ai_activity` (`POST /api/workspaces/:id/api-tokens` with
  `"purpose": "ai_activity", "projectIds": [...]`). It is created, hashed, expired, revoked and tied to its user's
  membership like any token. It must name its projects, each one its user edits, and is always `write`.
- **It does nothing else.** Core's access policy refuses it every operation but `aiActivity.report`
  (`403 token_purpose`) and shows it no project and no organization; Remote MCP lists it only
  `projectflare.ai_activity.publish` and `/api/cli/` refuses it. Nothing else reports: a general token, or the signed-in app, gets `403 ai_activity_token_required`.
- **The reporter is the token's user**, as authentication found it; a report has no field to name another.
- Out of reach answers as if the project did not exist (`404 project_not_found`): a project the token does not
  name, another organization's, or one the user left. A user who now only views it gets `403 forbidden`.

## Reports

A report states a session (client id, tool, optional title, state, sequence, start) and optionally one activity.
Core parses it (`domain/ai-activity.ts`) and records it (`recordAiActivityReportUseCase`):

| Field                                  | Rule                                                                                                               |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `clientSessionId`, `clientActivityId`  | 1–128 of `A–Z a–z 0–9 . _ : -`, opaque, chosen by the client.                                                      |
| `tool`                                 | A lowercase letter, then up to 31 lowercase letters, digits or `_`: `claude_code`, `codex`, `gemini_cli`, `other`. |
| `state`                                | `active`, `idle` or `ended`.                                                                                       |
| `sequence`                             | 1 to 2,147,483,647: a counter the client keeps per session, not a time.                                            |
| Times                                  | ISO 8601 with a zone; kept to the second in UTC; at most 5 minutes ahead of the server's clock.                    |
| Session `title`                        | One line, up to 120 characters.                                                                                    |
| Activity `title`, `summary`, `outcome` | One line up to 120; up to 2,000; up to 1,000 characters. Summary required.                                         |
| Activity period                        | `endedAt` not before `startedAt`, at most 24 hours later.                                                          |
| `kind`                                 | `implementation`, `investigation`, `review`, `testing`, `documentation` or `other`.                                |

### Session state

- **Only a newer sequence changes the session.** A report whose sequence is not higher than the last applied one
  changes nothing: not the state, not `last_seen_at`. A resend or a late report cannot bring an old state back or
  keep a gone session looking alive.
- `last_seen_at` is the server's time of the last applied report. Showing a session with no recent report as
  "unknown" is the reader's job (#95, #97): a client killed outright sends no end.
- **`ended` holds against every older report.** A newer report reopens the session and clears `ended_at`: Claude
  Code resumes a session under the same id after it ended, and the person sees the same conversation.
- The tool and the start stay as the first report gave them; the title changes only when a report gives one.

### Activities

- An activity is stored once per session and client id. Sending it again with the same content is a duplicate and
  stores nothing; the same id with other content is refused, `409 ai_activity_conflict`, and the report writes
  nothing.
- It may come late: after the session ended, or in a report whose state is stale. It is stored all the same.
- Status reports without an activity add no activity row.

### Writing

A report's session change and activity are written together, all or nothing: one D1 batch, or one PostgreSQL
transaction (`saveReport`). The rules above are decided in core on the session as read; the write then holds only
if the session is still as read (an insert while no session has the key, an update while `last_state_sequence` is
unchanged). When another report wrote in between, the use case reads again and decides again, so of reports sent at
once the highest sequence wins and every activity is stored once. An activity is stored for the session with the
report's key, whichever report created it.

Tests: `test/ai-activity.test.ts`, on D1 and PostgreSQL.

## Reporting

A client reports with the Remote MCP tool `projectflare.ai_activity.publish` and a recording token
([mcp.md](mcp.md)). Version 1 of the report:

```json
{
  "schemaVersion": 1,
  "projectId": "prj_…",
  "session": {
    "clientSessionId": "a378b5fe-…",
    "tool": "claude_code",
    "title": "Paging for the session list",
    "state": "idle",
    "sequence": 7,
    "startedAt": "2026-12-30T04:00:00Z"
  },
  "activity": {
    "clientActivityId": "a378b5fe-…:3",
    "startedAt": "2026-12-30T04:10:00Z",
    "endedAt": "2026-12-30T04:40:00Z",
    "title": "Keyset paging",
    "summary": "Added keyset paging to the session list and its tests.",
    "outcome": "Tests pass.",
    "kind": "implementation"
  }
}
```

- `activity` is optional (`null` or left out): a state alone, sent now and then, stores no activity row.
- The answer is `{ "sessionId", "state", "sequence", "applied", "activity": "stored" | "duplicate" | null }`:
  `applied` is false when the sequence was not newer, and `state` and `sequence` are then the stored ones.
- **Checked whole** (`parseAiReport`), before anything is stored: the version, every field of **Reports** above,
  and no field it does not know at any level (`unknown_argument:<name>` at the top, `unknown_field` with `field`
  such as `session.prompt` below). At most 16,384 bytes as JSON (`413 ai_activity_report_too_large`).
- **In order**: the token is a recording token naming the project, its user an editor (#94); each caller's rate
  limit, then the project's (below); the project shares AI Activity (`403 ai_activity_not_shared`); the report.
- **Room**: a session keeps at most 1,000 activities (`409 ai_activity_limit_reached`, `max`); an activity sent again
  is still answered `duplicate`.
- **Rate**: past each token's own limit, the reports of one project together are limited by the same
  `RATE_LIMITER` binding (`429 rate_limited`, key `<host>:ai_activity:<projectId>`); without the binding, neither
  ([limits.md](limits.md)).
- **Not audited**: clients report every few minutes; reports are what the page shows, not changes an organization
  audits. Turning sharing on or off is audited.
- Errors name the field, never echo what was sent; nothing of a report reaches a log.

### Retrying

Send the same report again, ids and `sequence` unchanged, after a timeout, a `429` or a `5xx`:

| Sent again                                 | Answer                                                             |
| ------------------------------------------ | ------------------------------------------------------------------ |
| The same report                            | `applied: false`, `activity: "duplicate"`: nothing more is stored. |
| A newer state meanwhile (higher sequence)  | It applies; an older one arriving late changes nothing.            |
| The same `clientActivityId`, other content | `409 ai_activity_conflict`: a client bug, not to retry.            |
| A `400` or `413`                           | Not to retry: the report breaks the contract.                      |
| `403 ai_activity_not_shared`               | Stop reporting to that project until it shares again.              |

## Reading

| Route                                                        | Answer                                                             |
| ------------------------------------------------------------ | ------------------------------------------------------------------ |
| `GET /api/projects/:id/ai-activity/sessions`                 | `{ items, hasMore, nextCursor }`, the latest started first.        |
| `GET /api/projects/:id/ai-activity/sessions/:sid/activities` | `{ session, items, hasMore, nextCursor }`, the latest ended first. |

- The project's viewers and up read them (`aiActivity.read`); anyone else gets `404 project_not_found`. A session of
  another project is `404 ai_session_not_found`. Reading stays open when sharing is off.
- Sessions filter by `userId`, `state`, `tool`, and start: `from` (included) and `to` (excluded), ISO 8601 times.
- Pages hold 50 (`limit` 1 to 200); `nextCursor` goes back as `cursor`. Sessions page by start and activities by
  end, which never change, so a session reporting meanwhile does not move between pages.
- A session shows `id`, `projectId`, `actorUserId`, `tool`, `title`, `state`, `startedAt`, `lastSeenAt` and
  `endedAt`; the client's own ids stay with the client. An activity shows `id`, `sessionId`, `kind`, `title`,
  `summary`, `outcome`, `startedAt` and `endedAt`.

Tests: `test/ai-activity-publish.test.ts` (reports, refusals, room, rate, lists), on D1 and PostgreSQL.

## Page

A project's **AI activity** page (`/projects/:slug/ai-activity`, in its navigation) is for its viewers and up.

- Its first panel says whether the project shares AI Activity. Project admins turn sharing on or off there; others
  read it. The setup steps (a recording token, the CLI's commands) open below it, and say what is never sent.
- The sessions are grouped by the day they started, the latest first, each with its title, period, member (by
  display name, or "Former member"), tool, state and last report. Opening one reads its activities: kind, period,
  summary and outcome.
- The state is what the client reported, not a guarantee: a session not ended and not heard from for 15 minutes is
  shown as **unknown**, whatever it last reported, since a killed session sends no end and a long tool call sends
  nothing.
- Filters (period, member, tool, state) are in the address (`?period=7d&member=…&tool=…&state=…`) and go to the API
  as its own filters; pages follow `nextCursor`.
- The list is read again every minute while the page is shown, and with Refresh.
- Summaries and outcomes are Markdown without HTML: raw HTML is shown as text and unsafe links are dropped, so what a
  client wrote is never run. Nothing on the page posts to tasks or notifications.
- In account settings, a token's purpose is **General** or **AI activity recording**. A recording token names its
  projects (never all of them), takes no access level, and is labelled in the list.

Tests: `test/frontend-app-ai-activity.test.tsx` (states, activities, filters, paging, sharing, refusals) and
`test/frontend-app-settings.test.tsx` (the recording token).

## Retention and deletion

Stopping and deleting are apart: turning sharing off refuses new reports and deletes nothing.

| Route                                                | Who                                   | Deletes                                | Audited as                        |
| ---------------------------------------------------- | ------------------------------------- | -------------------------------------- | --------------------------------- |
| `DELETE /api/projects/:id/ai-activity/sessions/:sid` | its reporter, or the project's admins | one session                            | `ai_activity.session.delete`      |
| `DELETE /api/projects/:id/ai-activity/mine`          | a project member                      | all of the caller's own sessions there | `ai_activity.sessions.delete_own` |
| `DELETE /api/projects/:id/ai-activity/sessions`      | the project's admins                  | every session there                    | `ai_activity.sessions.delete_all` |

- Each answers `{ deleted }`, the number of sessions; their activities go with them. Another person's session is
  `403 ai_session_not_yours` unless the caller administers the project; another project's is
  `404 ai_session_not_found`. The audit entry names the session or the project, never what was reported.
- No token deletes (`aiActivity.delete` and `aiActivity.deleteAll` need the signed-in app): a recording token only
  reports, and a read-only token changes nothing.
- **A deleted session stays deleted.** Its key (project, person, client id) is kept in `ai_session_deletions`, with
  nothing of its content, and a report for it is refused with `410 ai_session_deleted`, which a client drops
  ([ai-activity-client.md](ai-activity-client.md) "Failures"). Its queue's retries and a newer heartbeat alike.
- **Retention: 90 days** (`aiActivityRetention` in core's domain/ai-activity.ts). A session with no report for 90
  days goes with its activities on the hourly cron, at most 200 a run, oldest first (`ai_sessions_seen_idx`); kept
  keys older than 90 days go the same way. No exact time of deletion is promised.
- **Nothing older is accepted:** a report whose session started, or whose activity ended, more than 90 days ago is
  refused with `410 ai_activity_report_expired`, so a late retry cannot bring back what the cron removed. A kept key
  is not needed past then for the same reason.
- **With the project:** a project's sessions, activities, sharing and kept keys go with it (foreign keys), as when
  the sample project is removed; a person's go with their account. Backups include `ai_session_deletions`.
- **Export:** a project's export (its admins, `project.export`) holds `ai_sessions` and `ai_activities` as the page
  shows them: no client ids, no report counter, no tokens, nothing that was not shared.

Tests: `test/ai-activity-retention.test.ts` (deletion and who may, retries after a deletion, expiry, the cron's
batches, export, the project's removal, and many long sessions with retries and stops, on D1 and PostgreSQL), and
`test/frontend-app-ai-activity.test.tsx` (the delete buttons).

## Links to tasks

An activity needs no task. By hand, a project's editors link it to none, one or many of the project's tasks, and a
task may have many activities (`ai_activity_task_links`, migration 0054 / PostgreSQL 0046, one row per pair).

| Route                                                                | Who                    | Answer                                                 |
| -------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------ |
| `PUT /api/projects/:id/ai-activity/activities/:aid/tasks/:taskId`    | its editors            | `{ linked }`: false when it was linked                 |
| `DELETE /api/projects/:id/ai-activity/activities/:aid/tasks/:taskId` | its editors            | 204; `404 ai_activity_link_not_found`                  |
| `GET /api/tasks/:taskId/ai-activities`                               | whoever reads the task | `{ items: [{ ...activity, session }] }`, the latest 50 |

- Both must be the project's: an activity of another project is `404 ai_activity_not_found`, a task of another
  project (or none) `404 task_not_found`, whoever may see it there. Viewers and tokens do not link
  (`aiActivity.link`: a project editor, never a read-only or recording token).
- A session's list of activities gives each one's `tasks` (`id`, `number`, `title`).
- **A link is all it does.** It changes nothing of the task (status, progress, version, history) or of the activity;
  nothing is linked, completed or made by the server.
- It goes with its activity (a deletion, the 90 days) or its task (with its project), and only it: neither takes the
  other. A link is not audited, like the task's own edits in the app.
- **A task from an activity** is made only when someone asks, on the AI Activity page: its title and summary fill in
  the form, the person checks and changes them, and the project's own task creation makes it, then the link. The
  dialog closes once the task is made, so it is not made twice; when the link fails after that, the page says the task
  was made and asks to link it again.
- A task's page lists its linked activities with their summaries, and opens the AI Activity page.

Tests: `test/ai-activity-task-links.test.ts` (many to many, duplicates, other projects and roles, nothing changed on
the task, links gone with either side, on D1 and PostgreSQL) and `test/frontend-app-ai-activity.test.tsx` (linking,
unlinking, the task made from the work, the task's page). `e2e/ai-activity.spec.ts` runs the whole way in a
browser: sharing turned on, a recording token's report through `/mcp`, linking, a task made from the work and its page,
then deleting the session.
