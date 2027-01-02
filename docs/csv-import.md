# CSV Import (design)

Design for issue #44: bring tasks in from a generic CSV file, with a preview, per-row checks and protection against importing the same file twice. This memo settles the open questions; it is implemented (issue #73) as described, with the notes under "Implementation".

Scope: a generic CSV and ProjectFlare's own `tasks.csv` (from the project export) only. No converters for particular services (Jira, Backlog, Redmine…), no comments, attachments or history, no scheduled or repeated imports. Restoring a ProjectFlare backup to another instance (`docs/implementation-plan.md`, phase 5) is a different feature with a different format.

## Decisions

### 1. Parsing happens in the browser

The page reads the file, parses it, shows the preview and sends the checked rows in chunks. The Worker never holds the whole file, so its CPU and memory limits do not bound the file size.

- A small RFC 4180 reader of our own, the counterpart of `csvCell` in `features/export-project/model/build-project-export.ts`: quoted fields, `""` inside quotes, CRLF or LF, a leading BOM. No new dependency.
- The file must be UTF-8 (with or without BOM). A file that is not valid UTF-8 is refused with a message that says to save it as "CSV UTF-8". Shift_JIS from older Excel is not decoded: `TextDecoder("shift_jis")` works in browsers, but guessing the encoding is unreliable, so we ask instead of guessing.
- Empty lines are skipped. A row with more cells than the header is an error for that row.
- The export puts a `'` before a cell a spreadsheet would read as a formula (one that starts with `=`, `+`, `-`, `@`, a tab or a carriage return; see `docs/security.md`). The reader takes off a `'` followed by one of these, so a project's own `tasks.csv` imports back as it was. Any other `'` at the start of a cell stays.

### 2. Column mapping

Fields: title (required), description, status, priority, assignee, category, milestone, tags, start date, due date.

- The page guesses the mapping from the header row. It matches the export's own names (`title`, `status`, `assignee`, `priority`, `starts_on`, `due_on`, `milestone`, `category`, `tags`) and common English and Japanese names (`Name`/`Summary`/`件名`/`タイトル`, `Due`/`期限`/`期限日`, `Assignee`/`担当者`…), ignoring case and spaces.
- Each field has a select ("Not imported" or a column), so the guess can be changed. Columns not mapped are ignored. The export's `key`, `progress`, `parent`, `created_at`, `updated_at` and `completed_at` are not imported (see 5 and 7 for `key`).
- Values: dates as `YYYY-MM-DD` or `YYYY/MM/DD` (a time part is dropped); priority as `low`/`medium`/`high`/`urgent` or `低`/`中`/`高`/`緊急`; tags split on commas (the export's format) and trimmed; status, category and milestone by name (case-insensitive) or id; assignee by e-mail, then by display name among the project's members.

### 3. Checking: dry run on the server

`POST /api/projects/:projectId/tasks/import` with `{ dryRun: true, rows: [...] }` returns, for each row, `ok` or a list of errors with a code and the field (`title_required`, `task_status_not_found`, `assignee_not_member`, `date_invalid`, `priority_invalid`, `milestone_not_found`, `title_too_long`…). Nothing is written.

The preview shows the first rows and every row with an error, and the counts. Rows with errors can be left out, and the rest imported. The page checks the format itself first (dates, required title) so most mistakes show at once, but the server's check is the one that counts: names are resolved against the project as it is then.

The same endpoint without `dryRun` checks again and writes. A row that fails then (for example, a status deleted in between) is reported and not written; the others in the chunk are written.

### 4. References that do not exist

| Field     | Not found                                                                                                                                                  |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status    | Error. Statuses are the project's workflow; making one from a typo would be worse than stopping. Empty: the first status.                                  |
| Assignee  | Error. Only members can be assigned; inviting people is not part of an import. Empty: unassigned.                                                          |
| Category  | The project's category with that name, case aside (`Design` for `design`), else created under the name as first typed; the preview says which will be new. |
| Milestone | The same; one created has no date.                                                                                                                         |
| Priority  | Error for a value it does not know. Empty: medium.                                                                                                         |

### 5. Importing the same file twice

No new table or column. Two checks, both reported in the dry run:

- **A `key` column that matches a task of this project** (a project's own export imported back into it): the row is skipped as "already exists". Keys from another project's export do not match, so those rows are imported as new tasks.
- **A row with the same title and due date (or the same title without a due date) as a task already in the project, or as an earlier row of the file**: a warning, not an error. Such rows are left out by default, and a checkbox includes them.

Option (a), a stored hash of each row, needs a table and still misses a file that was edited a little. Option (b), an import id on `tasks`, needs a column. The warning catches the common case (the same file twice) and leaves the decision to the person, who can see the rows.

Each import has an id made by the page. It goes into the audit log entry and into `task_events` as the `operation_id` of the created tasks, so an import can be found and its tasks listed afterwards.

### 6. Size and chunks

- At most 5,000 rows per file; a larger file is refused before the preview, with the count.
- A project holds at most 10,000 tasks (`docs/limits.md`): a request whose new tasks would pass that is refused as a
  whole, dry run included, with `409 { "error": "limit_reached", "limit": "tasksPerProject", "max": 10000 }`.
- The page sends 100 rows per request. The server creates them in one D1 batch, one `INSERT` per task, so D1's limit on bound parameters per statement is never reached. Each chunk is a transaction of its own.
- The page shows progress by chunk. If a request fails (network, 5xx), the page stops and offers "Resume". Chunks already written are not sent again, because the page keeps which chunks succeeded. If the page is closed during an import, opening the file again and importing re-runs the duplicate check of 5, which shows the rows already imported.
- Rows keep the file's order: within a chunk, and chunk by chunk, so task numbers follow the file.

### 7. Parents and dependencies

Not imported in the first version. They depend on the order of the rows and on keys that do not exist yet. A later version could map the export's `parent` column after all rows are written.

### 8. Permissions and audit

- Editors and above (`project("editor")` in the route table). A read-only API token is refused.
- One audit log entry per import: action `tasks.imported`, with the import id, the file name, the counts (created, skipped, failed) and the new categories and milestones. Not one entry per task.
- An import belongs to the person who started it. Its id shows in its tasks' history, so another editor who sends it gets `403 import_not_owned`, both for more rows and for finishing it. A finished import takes no more rows (`409 import_finished`).
- Each task has `source = "import"`, and its `created` event in `task_events` has source `import`, which is already an allowed value.
- Automations run for imported tasks as for tasks created in the UI, because an import is a create. The audit entry says so, and the preview warns when the project has active rules on task creation.

## API

```
POST /api/projects/:projectId/tasks/import
{ "importId": "…", "dryRun": true, "rows": [{ "line": 2, "title": "…", "status": "…", … }] }

200 { "rows": [{ "line": 2, "result": "ok" | "error" | "skipped" | "warning", "errors": [{ "field": "status", "code": "task_status_not_found" }], "taskId": "…" }],
      "newCategories": ["…"], "newMilestones": ["…"] }
```

`line` is the row's line in the file, so messages can point at it. The response's order is the request's.

## Implementation

- Server: `packages/core/src/domain/task-import.ts` (how values are read: dates, priorities, tags, names, the duplicate key) and `application/usecases/import-tasks.ts` (checking and writing a chunk; the audit entry). Routes in `packages/cloudflare/src/presentation/http/import-routes.ts`.
- A chunk reads only the project's tasks its rows could match, never the project's whole list: by the numbers its keys name (`importKeyNumber`), and by its titles and due dates (`TaskImportPorts.existing`, each list bound as one JSON parameter). Titles are looked up in an index of each task's title trimmed as JavaScript trims it, with A–Z in lower case (`tasks_project_title_key_idx`, `migrations/0045_task_title_index.sql`), for rows with a due date and without one alike: the SQL's `lower()` folds A–Z only, so each title is looked up in every form a stored title JavaScript reads as it may have there (`storedTitleKeys`: other letters in upper case, "İ", the Kelvin sign…). A title with more than 32 such forms (a long word in Cyrillic or Greek, for instance) is matched without the index, by its length, reading the project's tasks of the rows' due dates (or without one). The use case then compares exactly, as before (`importName`, `duplicateKey`), so what is found is the same. The task limit is checked with the project's count, which reads an index alone (one entry a task), not the tasks' rows.
- A chunk's tasks are written by `createTasksInOrder`, one D1 batch (a PostgreSQL transaction): each `INSERT` takes the project's next number, then its `created` event and outbox row. After the batch the chunk's outbox rows are sent to the queue together (one `sendBatch`, marked sent with one update), not one task after another. Categories and milestones are made by name first, one each however many rows name them (`nameKey`: case and surrounding spaces aside), with an insert-or-get, so one made in between by someone else is used rather than failing.
- The audit entry is written by `POST /api/projects/:projectId/tasks/import/finish`, which the page calls after its last chunk: `created` is counted from the `created` events with the import's id, so it is right even after a resume; `skipped`, `failed`, the file name and the new names are what the page reports. Called twice, it writes one entry. Only the person whose `created` events carry the id (or, with none yet, whoever finishes it first) can write that entry.
- A task whose status is a done status gets `completed_at` at once, as when it is created in that status in the app.
- Browser: `apps/web/src/features/import-tasks` (the reader, the guessing and the page's own checks in `model/csv.ts`). Project settings → Import, for editors and above. Rows the page refuses itself (no title, a bad date or priority, more cells than the header) are not sent.

## Tests

- The CSV reader: quotes, `""`, CRLF and LF, BOM, empty lines, ragged rows, and a round trip with `tasksCsv` from the export.
- Column guessing, from the export's header and from common English and Japanese headers.
- API on D1 and PostgreSQL: dry run writes nothing; each error code; categories and milestones created; a project's own keys skipped; a chunk with a failing row writes the others; editor only; one audit entry. Keys and likely duplicates found as JavaScript compares them (non-ASCII case, "İ", padded titles, an empty due date), within and across chunks, a dry run answering as the real run; on D1, a 100-row chunk into a project of 3,000 tasks reads about 130 rows, not the project's list, and its titles are found from the index, with or without due dates (`test/task-write-reads.test.ts`).
- E2E: choose a file, change a mapping, see an error row, leave it out, import, see the tasks.
