# Recurring Tasks (design)

Design for issue #43: tasks made on a schedule (a weekly meeting's preparation, a monthly invoice, a daily check). A task made twice, or not at all, costs more trust than the feature gives, so this memo settled the open questions before any code. The data, rules and generation (#74) and the settings UI (#75) are implemented as described here.

Scope: daily, weekly and monthly rules with an interval. No full RRULE, no holiday calendars, no sync with outside calendars.

## Decisions

### 1. What a recurrence makes: a task template

A recurrence points at a **task template** (#37, `task_templates`): the task it makes gets the template's title, description, priority, category and tags, as the new task form does with `initialTaskValues`. On top, the recurrence holds what a template does not: the assignee, the due-date offset (8) and the milestone (optional).

Pointing at a template, not at a task, means editing what recurs is editing one template, which is shown and kept in one place. Referring to a task (b) would change what recurs whenever that task is edited; holding the values in the recurrence (c) would be a second template editor. If a template is deleted, its recurrences are paused with the reason `template_deleted` (not deleted), and the settings page says so.

### 2. Rules

```ts
type RecurrenceRule =
  | { freq: "daily"; interval: number } // every N days
  | { freq: "weekly"; interval: number; weekdays: Weekday[] } // every N weeks on these days
  | { freq: "monthly"; interval: number; day: number } // every N months on day 1–31
  | { freq: "monthly"; interval: number; week: 1 | 2 | 3 | 4 | -1; weekday: Weekday }; // e.g. 2nd Tuesday, last Friday
```

- `interval` is 1–12 for months, 1–52 for weeks and 1–365 for days. A rule also has `starts_on` (its first possible day) and an optional `ends_on`.
- Stored as JSON (`rule_json`), with `version: 1`, checked by one function in `packages/core/src/domain/recurrence.ts`.
- Weeks start on Monday when counting the interval: "every 2 weeks" counts from the Monday of `starts_on`'s week.

### 3. Time zone: on each recurrence

Each recurrence keeps an IANA time zone (`Asia/Tokyo`), defaulting to the creator's browser zone when it is made, and editable. The workspace has no time zone setting, and adding one would change other features (reports, due-date checks) at the same time. A recurrence's own zone is all it needs, and a workspace default can later fill it in without a migration of meaning.

An occurrence is a **local date** in that zone (`occurrence_date`, `YYYY-MM-DD`). The task is made at **06:00 local time** on that date, so it is there at the start of the working day. 06:00 also stays clear of the hour that daylight saving skips or repeats in the zones that have it, so no occurrence time falls in that gap.

Date arithmetic uses `Intl.DateTimeFormat` with `timeZone` to turn instants into local dates, and plain calendar arithmetic on dates (no time of day) for the rule. No date library.

### 4. Month ends

A monthly rule on day 29, 30 or 31 makes the task on the month's last day in shorter months (31 → Feb 28, or Feb 29 in a leap year → Mar 31 → Apr 30). "Last Friday" is `week: -1`. A 5th weekday is not offered; "last" covers what people mean.

### 5. When the last one is still open

A setting per recurrence, `skip_if_open`, off by default:

- **Off (default)**: a task is made for every occurrence. Missing work stays visible as overdue tasks.
- **On**: an occurrence is skipped (recorded as `skipped`) while the task made last time is open. This suits "check the backups": one open check is enough.
  Open is core's `isOpenTask` (docs/architecture.md, "Open Tasks"): a status neither done nor archived, or one the
  project has deleted. A last task that was archived or deleted does not hold the next one back.

### 6. Never twice: record first, then make

Table `task_recurrence_runs` with a unique key `(recurrence_id, occurrence_date)`, as `automation_runs` does with `(rule_id, trigger_key)`.

1. The hourly Cron (`scheduled()` in `worker.ts`, its steps in `scheduled-work.ts`, `crons = ["0 * * * *"]`) finds recurrences with `next_run_at <= now` and not paused, at most 500 a run (100 of one project, projects taking turns; a project has at most 100 recurrences: `docs/limits.md`, "Scheduled work"), and sends one Queue message per due occurrence to `PROJECTFLARE_QUEUE`.
2. The consumer inserts the run row `(recurrence_id, occurrence_date, status = 'running')`. If the insert conflicts, the occurrence is already handled: the message is acknowledged and nothing else happens.
3. It makes the task (`createTaskWithHistoryUseCase`, `source = "recurrence"`) and the run row's `task_id` and `status = 'created'` in **one transaction** (D1 batch).
4. It moves the recurrence's `next_run_at` to the next occurrence.

A retry after 2 sees the conflict and stops. A failure in 3 rolls back both writes; the run row from 2 stays `running`, and a retry changes it to `created` (an attempt counter, as in `automation_runs`). A run row left `running` for more than an hour is retried by the next Cron. The Queue's `max_retries = 5` bounds the attempts; after that the run is `failed` with the error, shown on the recurrence.

### 7. Catching up: only the latest

If the Cron did not run for a while (an outage, or a paused recurrence that is resumed), only the **latest** missed occurrence is made. The ones before it are recorded as `missed`, so the history shows them, and no pile of old tasks appears at once. A recurrence created with a `starts_on` in the past starts from the next occurrence.

### 8. Due and start dates

- `due_offset_days` (0–365, default 0): the due date is the occurrence date plus this many days. 0 means due the same day.
- `start_on_occurrence` (default on): the start date is the occurrence date.

### 9. Pause, resume and changes

- **Pause** stops making tasks (`paused_at`). **Resume** computes `next_run_at` from now: by 7, the occurrences in between are not made.
- **Changing the rule, the time zone or the start** recomputes `next_run_at` from now. Runs already recorded stay as they are; tasks already made are not touched.
- Changing the template, the assignee or the offsets affects the next task only.
- Deleting a recurrence deletes its runs (cascade) and keeps the tasks it made.

### 10. Permissions and audit

- Editors and above create, change, pause and delete recurrences. Viewers see them.
- Each task made has `source = "recurrence"`. Its `created` event in `task_events` has actor type `system` and source `automation`, with the recurrence's id in the operation. Both are values the table already allows.
- Recurrence changes (create, change, pause, resume, delete) are written to the audit log. Each task made is not; `task_events` already records it.

## Data

Additive migrations only (D1 and PostgreSQL):

```sql
CREATE TABLE task_recurrences (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  template_id TEXT REFERENCES task_templates(id) ON DELETE SET NULL,
  assignee_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  milestone_id TEXT REFERENCES task_milestones(id) ON DELETE SET NULL,
  rule_json TEXT NOT NULL,
  timezone TEXT NOT NULL,
  starts_on TEXT NOT NULL,
  ends_on TEXT,
  due_offset_days INTEGER NOT NULL DEFAULT 0,
  start_on_occurrence INTEGER NOT NULL DEFAULT 1,
  skip_if_open INTEGER NOT NULL DEFAULT 0,
  next_run_at TEXT,             -- UTC; NULL when it has ended
  paused_at TEXT,
  paused_reason TEXT,           -- 'user' | 'template_deleted'
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_task_recurrences_due ON task_recurrences (next_run_at) WHERE paused_at IS NULL;

CREATE TABLE task_recurrence_runs (
  id TEXT PRIMARY KEY,
  recurrence_id TEXT NOT NULL REFERENCES task_recurrences(id) ON DELETE CASCADE,
  occurrence_date TEXT NOT NULL,  -- local date in the recurrence's zone
  status TEXT NOT NULL CHECK (status IN ('running', 'created', 'skipped', 'missed', 'failed')),
  task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  attempts INTEGER NOT NULL DEFAULT 1,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (recurrence_id, occurrence_date)
);
```

The template's `ON DELETE SET NULL` together with the pause of 1 means deleting a template never makes tasks with empty titles. The worker pauses a recurrence whose `template_id` is NULL instead of running it.

## Pure functions and their tests

All date logic is in `packages/core/src/domain/recurrence.ts`, with no I/O:

- `checkRecurrenceRule(json)`: the rule's shape and limits.
- `occurrencesBetween(rule, startsOn, fromDate, toDate)`: the local dates in a range.
- `nextOccurrence(rule, startsOn, afterDate)`.
- `occurrenceInstant(date, timezone)`: 06:00 local as UTC.
- `localDate(instant, timezone)`.

Tests cover the boundaries:

- Jan 31 monthly through a year, in a leap year and a common year.
- "Last Friday" and "2nd Tuesday" across months that start on each weekday.
- Every 2 weeks across a year boundary.
- `America/New_York` and `Europe/Berlin` across both daylight-saving changes. `Asia/Tokyo` has none.
- `Pacific/Auckland` and `Pacific/Kiritimati`, where the local date is a day ahead of UTC.
- `ends_on`.

The worker's idempotency is tested on D1 and PostgreSQL:

- the same message twice makes one task;
- a failure between the run row and the task, then a retry, makes one task;
- after a gap only the latest occurrence is made and the earlier ones are `missed`;
- `skip_if_open` skips while the last task is open;
- a deleted template pauses the recurrence.

## UI

Project settings → **Recurring** tab, next to Templates.

- The list shows each recurrence's template, its rule in words ("Every 2 weeks on Mon and Thu"), its next date and its last run.
- A dialog edits the rule, the time zone, the offsets, the assignee and `skip_if_open`. It previews the next five dates.
- The recurrence's runs are listed, with failures and skipped or missed occurrences.
- A task made by a recurrence shows "From recurrence: <name>" in its details (`GET /api/tasks/:taskId/recurrence`, asked only for tasks whose source is `recurrence`).
- The dialog's preview calls `upcomingOccurrences` from `@projectflare/core` (the web app depends on the core package for it), so it shows the dates the server will schedule. Rule words and weekday names come from `Intl.DateTimeFormat`.

## Implementation (#74)

- Rules and dates: `packages/core/src/domain/recurrence.ts` (`checkRecurrenceRule`, `nextOccurrence`, `occurrencesBetween`, `occurrenceInstant`, `localDate`, and `dueOccurrences` / `nextRunFrom` / `upcomingOccurrences`, which the cron, the API and a preview share). Weekdays are ISO numbers, 1 (Monday) to 7 (Sunday). `next_run_at` is an ISO 8601 UTC instant.
- Use cases: `packages/core/src/application/usecases/manage-recurrences.ts`. The cron (`findDueRecurrencesUseCase`) sends a `recurrence.run` message per due recurrence, for its latest due date; the consumer (`runRecurrenceUseCase`) records the earlier ones as `missed`.
- The task and its run's `created` are one write: `TaskRepository.create` takes the run with the task (`guard.recurrenceRun`), and the batch fails if the run is no longer `running`.
- A failed attempt gives its run back with the error (the queue's retry takes it over at once); a run left `running` by a worker that stopped is taken over after 15 minutes. The fifth failed attempt records the run as `failed` with the error and moves the recurrence on.
- Deleting a template pauses its recurrences at once (`template_deleted`); a run that finds its template gone does the same.

### API

Viewers read; editors and above change. Changes are in the audit log (`recurrence.create`, `.update`, `.delete`, `.pause`, `.resume`).

| Method and path                                        | Body / result                                                                                                                        |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/projects/:projectId/recurrences`             | The recurrences, oldest first, each with `templateName` and `lastRun`                                                                |
| `POST /api/projects/:projectId/recurrences`            | `{ templateId, rule, timezone, startsOn?, endsOn?, dueOffsetDays?, startOnOccurrence?, skipIfOpen?, assigneeUserId?, milestoneId? }` |
| `PATCH /api/projects/:projectId/recurrences/:id`       | The fields to change. A change to `rule`, `timezone`, `startsOn` or `endsOn` moves `nextRunAt` to the first occurrence from now      |
| `DELETE /api/projects/:projectId/recurrences/:id`      | Its runs go too; the tasks it made stay                                                                                              |
| `POST /api/projects/:projectId/recurrences/:id/pause`  |                                                                                                                                      |
| `POST /api/projects/:projectId/recurrences/:id/resume` | From the next occurrence ahead; `409 recurrence_template_missing` without a template                                                 |
| `GET /api/projects/:projectId/recurrences/:id/runs`    | The latest 100 runs, newest first                                                                                                    |

A rule is `{ "freq": "daily", "interval": 1 }`, `{ "freq": "weekly", "interval": 2, "weekdays": [1, 4] }`, `{ "freq": "monthly", "day": 31 }` or `{ "freq": "monthly", "week": -1, "weekday": 5 }`.
