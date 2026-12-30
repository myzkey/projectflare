# AI Activity

What people do with AI tools in a project, shared by their own client: sessions of a tool (a Claude Code session)
and summaries of their work. It is kept apart from tasks, task history, notifications and the audit log, and needs
no task: a project without any task records it the same (#91).

This page is the data model and its rules (#93), and who may report and read (#94). The receiving contract (#95), the
client (#96), the page (#97) and retention (#98) build on it. What Claude Code can report is in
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

| Who                                   | May                                                                                                                   |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| A project's viewers and up            | Read whether it shares AI Activity (`GET /api/projects/:id/ai-activity/settings`), and what was shared (#95, #97).    |
| A project's admins                    | Turn sharing on or off (`PUT …/ai-activity/settings` `{ "enabled": true }`), audited as `ai_activity.sharing.update`. |
| A recording token, its user an editor | Report to a project the token names, while the project shares (`aiActivity.report`).                                  |

- **Sharing is off** until a project's admin turns it on: a project without a setting does not share. Off refuses
  new reports (`403 ai_activity_not_shared`) and keeps what was shared; deleting it is another operation (#98).
- **A recording token** is an API token with purpose `ai_activity` (`POST /api/workspaces/:id/api-tokens` with
  `"purpose": "ai_activity", "projectIds": [...]`). It is created, hashed, expired, revoked and tied to its user's
  membership like any token. It must name its projects, each one its user edits, and is always `write`.
- **It does nothing else.** Core's access policy refuses it every operation but `aiActivity.report`
  (`403 token_purpose`) and shows it no project and no organization; Remote MCP lists it no tool and `/api/cli/`
  refuses it. Nothing else reports: a general token, or the signed-in app, gets `403 ai_activity_token_required`.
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
