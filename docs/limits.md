# Limits, Read-Only And Stopping An Instance

Limits here protect an instance from overload and running out of room. They are not plans: a self-hosted
installation has none unless its operator sets them, and billing or plan decisions belong to whoever runs a managed
offering (its control plane), outside this repository.

## What exists, and who limits what

| What                                     | Limit                                                                                                                                             | Where                                                                     |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Request body                             | 4 MiB; 33 MiB for attachment uploads; 2 MiB for webhooks; restores: 16 MiB a page of rows, 33 MiB a file                                          | ProjectFlare (`request-limits.ts`), always                                |
| One attachment                           | 8 MiB for images, 32 MiB for videos; only checked types                                                                                           | ProjectFlare (`domain/attachment.ts`), always                             |
| Task text                                | title 500, description 100,000 characters                                                                                                         | ProjectFlare (`domain/task-input.ts`), always                             |
| Tasks in a project, task lists           | **task lists** below (409 `limit_reached`, `tasksPerProject`)                                                                                     | ProjectFlare (`domain/task-input.ts`), always                             |
| Flow metrics and reports                 | 50,000 status changes a request (**task lists** below)                                                                                            | ProjectFlare (`domain/task-metrics.ts`), always                           |
| Task fields another system sends         | `source` 100, `externalUrl` / GitHub / Backlog issue URL 2,000 characters                                                                         | ProjectFlare (`domain/task-input.ts`), always                             |
| Task tags                                | 50 characters a tag (400 `value_too_long`, `field`: `tags`); a task keeps the first 12                                                            | ProjectFlare (`domain/task.ts`), always                                   |
| Category / milestone names               | 60 / 120 characters, also when a task or an import makes one by name                                                                              | ProjectFlare (`domain/task-category.ts`, `domain/milestone.ts`), always   |
| Status names, organization names         | 60 / 200 characters (400 `value_too_long`, `field`: `name`), trimmed, one line                                                                    | ProjectFlare (`domain/task.ts`, `domain/project.ts`), always              |
| Any text value                           | well formed, no control characters but tab and line breaks (400 `invalid_text`); at most 1,500,000 UTF-8 bytes                                    | ProjectFlare (`domain/values/text.ts`), always                            |
| Statuses, templates, saved views         | 50 statuses and 100 templates a project; 50 saved views per person and 50 shared, per project (409 `*_limit_reached`)                             | ProjectFlare (use cases), always                                          |
| Task dependencies                        | 5,000 a project (409 `dependency_limit_reached`); none that closes a loop (400 `dependency_cycle`)                                                | ProjectFlare (`manage-task-collaboration.ts`), always                     |
| Attachment filename                      | 255 characters; a longer one is cut, keeping its extension                                                                                        | ProjectFlare (`domain/attachment.ts`), always                             |
| Generic webhook events                   | see **Generic webhooks** below                                                                                                                    | ProjectFlare (`domain/webhook.ts`), always                                |
| Wiki pages and their revisions           | 10,000 pages a project (409 `wiki_page_limit_reached`); revisions: see **Wiki** below                                                             | ProjectFlare (`domain/wiki.ts`), always                                   |
| CSV import                               | 5,000 rows a file, 100 a request                                                                                                                  | ProjectFlare (`domain/task-import.ts`), always                            |
| Automation rules and their runs          | **automation limits** below (409 `automation_limit_reached`; runs skipped)                                                                        | ProjectFlare (`domain/automation.ts`), always                             |
| Notifications                            | title 200, body 10,000 characters, trimmed, neither blank (REST, MCP, automations alike)                                                          | ProjectFlare (`domain/notification.ts`), always                           |
| Integration names                        | webhook endpoint and notification channel names 120; an endpoint's `source` 100 characters                                                        | ProjectFlare (`domain/webhook.ts`, `domain/notification.ts`), always      |
| Comments                                 | 100,000 characters, not blank: written here, through the API or MCP, or synced from GitHub                                                        | ProjectFlare (`domain/task-collaboration.ts`), always                     |
| Task references in a document            | one lookup of at most 50 task keys (400 `invalid_task_keys`, `field`: `keys`); the app asks for no more                                           | ProjectFlare (`domain/task-reference.ts`), always                         |
| GitHub links and deliveries              | owner 39, repository 100 characters (GitHub's rules); event, delivery id and action 100 characters                                                | ProjectFlare (`domain/github.ts`), always                                 |
| Plugin settings                          | 16,000 characters as JSON, only what the plugin's `settingsSchema` lists; strings 2,000 characters                                                | ProjectFlare (`domain/plugin.ts`), always                                 |
| Emails, people's names                   | an email 254 characters (an invitation, the provisioned owner); a person's name 80 (**sign-in names** below)                                      | ProjectFlare (`domain/values/text.ts`, `domain/access.ts`), always        |
| Recurrences and the hourly cron          | **scheduled work** below (409 `recurrence_limit_reached`; per-pass caps)                                                                          | ProjectFlare (cron in `worker.ts`), always                                |
| Organizations one person owns            | 50; see **Organizations** below (409 `workspace_limit_reached`)                                                                                   | ProjectFlare (`domain/project.ts`), always                                |
| AI Activity reports                      | 16,384 bytes a report; 1,000 activities a session; a project's reports together under `RATE_LIMITER` ([ai-activity.md](ai-activity.md#reporting)) | ProjectFlare (`domain/ai-activity.ts`), always; the rate with the binding |
| Requests per caller (API, MCP, webhooks) | the `RATE_LIMITER` binding's limit (429 `rate_limited`); none without the binding                                                                 | Cloudflare Rate Limiting, set in `wrangler.toml`                          |
| Projects, people, storage, one file      | **instance limits** below (409 `limit_reached`); none unless set                                                                                  | ProjectFlare, set by the operator                                         |
| Queue retries                            | `max_retries` and the dead-letter queue                                                                                                           | Cloudflare Queues, set in `wrangler.toml`                                 |
| CPU, requests, D1 / R2 / Queue usage     | the account's plan                                                                                                                                | Cloudflare; read from its analytics, never counted here                   |

ProjectFlare does not count every request or compute usage for billing: what the platform measures (requests, CPU,
storage, queue operations) is read from Cloudflare by the operator.

## Names, tags and filenames

Text that every task list repeats is bounded on every way in, so one editor cannot make other people's lists heavy:

- **Tags.** Each tag is at most 50 characters. REST (including bulk changes), MCP and webhooks refuse a longer one with
  `400 value_too_long` (`field`: `tags`); a CSV import row with one is an error (`tag_too_long`); a template refuses
  it with `400 template_tag_too_long`. A task keeps its first 12 tags (a template up to 20, of which a task made from
  it keeps 12). Tags already stored are not changed; saving a task sends its tags again, so a longer one has to be
  shortened then.
- **Category and milestone names.** 60 and 120 characters, the same whether the category or milestone is made on its
  own page or by naming it on a task (`categoryName` / `milestoneName` in REST and bulk changes): past them the
  answer is `400 category_name_too_long` / `milestone_name_too_long` and nothing is made. A CSV import row that would
  make one with a longer name is an error with the same code.
- **Names that differ only by case** are the same category or milestone. A task (`categoryName` / `milestoneName`)
  or a CSV import row that names `design` gets the project's `Design` (the exact spelling first, if both exist), and
  the category and milestone pages refuse a second name that differs only by case (`409 category_name_taken` /
  `milestone_name_taken`). A category or milestone named on a task is made only once the rest of the task has passed
  its checks, so a refused task (400) leaves none behind. Two requests that make the same new name at once, even
  under different cases (`design` and `Design`), both get the one row (an insert-or-get on the project's unique
  `name_key`), never a database error; on the category and milestone pages the second gets the same 409 as above
  (docs/database.md, "Identity and integrity").
- **Attachment filenames.** At most 255 characters, with control characters removed. A longer name is not refused:
  it is cut at the end of its name, keeping an extension of up to 15 characters (`a…a.png`).
- The web forms hold their inputs to the same lengths (the tags field to room for the tags a task or template keeps):
  each form's `maxLength` is the constant core checks with, imported from `packages/core/src/domain`, never a number
  of its own (`test/domain-constants.test.ts` fails on one).
- **Sign-in names.** The name a new person gets from their identity (the `name` claim of a managed instance's ID
  token, Cloudflare Access's name) is a person's name like any other (`personNameFromIdentity` in
  `domain/access.ts`, applied by `sign-in.ts` on both ways in), but a sign-in is never refused for it: the person
  cannot change what their provider sends. Runs of spaces become one, a name longer than 80 characters is cut to 80
  (never halving a character), and a name that is not one (blank, control characters, broken text) gives way to the
  email's local part (`ada` for `ada@example.com`), made the same way. Names already stored are not changed; the
  profile page renames with the usual rule (400 `invalid_name` past 80).

## Statuses, templates, saved views and dependencies

What a project keeps of these is bounded, like its tasks, so one editor cannot make its board, settings or Gantt
chart heavy for everyone:

| Limit                    | Max   | Answer past it                                                                               |
| ------------------------ | ----- | -------------------------------------------------------------------------------------------- |
| `taskStatusesPerProject` | 50    | `409 { "error": "task_status_limit_reached", "limit": "taskStatusesPerProject", "max": 50 }` |
| `templatesPerProject`    | 100   | `409 template_limit_reached`                                                                 |
| `ownViewsPerProject`     | 50    | `409 saved_view_limit_reached`: one person's own views in a project                          |
| `sharedViewsPerProject`  | 50    | `409 saved_view_limit_reached`: the views a project shares (also when sharing one's own)     |
| `dependenciesPerProject` | 5,000 | `409 dependency_limit_reached`; adding a link that exists already is not refused             |

A project that holds more from before these limits keeps them; only new ones are refused. A dependency that would
close a loop (A waits for B, B for C, C for A) is refused with `400 dependency_cycle`.

Each of these is checked again by the write itself, atomically, so several made at the same moment never take a
project past its limit. Statuses, templates and saved views (made, or moved between one's own and the shared ones)
are counted in the same step as the insert or move (as wiki pages are, below). A dependency is written only if the
project's dependencies have not changed since the use case checked the limit and the loop against them (the
project's `dependency_version`); one that lost the race is checked again against the list that now holds the other,
so two links added at once can never close a loop either. A request whose list keeps changing gives up after three
tries with `409 conflict`.

## Generic webhooks

A generic webhook endpoint's token only lets an outside system make tasks in one project. What its requests make
the instance keep is bounded, so a token in the wrong hands cannot fill the database:

- Every way of making a task (REST, MCP, webhooks, GitHub) checks the task fields in the table above; a value past
  its limit is `400 value_too_long` with the `field`.
- Before an event is kept, its `source` (100 characters) and `Idempotency-Key` header (200 characters) are checked:
  past them the request answers `400 value_too_long` (`field`: `source` or `idempotencyKey`) and nothing is stored.
- The event keeps at most the first 2,000 characters of the JSON body (`payload_json` then holds
  `{ "endpointId", "truncated": true, "length", "preview" }`); the task holds the mapped fields.
- Each endpoint keeps its newest 1,000 events: a new one deletes the oldest past that. A key whose event was deleted
  this way is new again.
- The hourly cron deletes webhook events (generic and GitHub) once processed or skipped for 30 days, failed or still
  queued for 7 days, and generic events whose endpoint is gone (its project deleted). Deleting an endpoint deletes
  its events. While the instance is read-only, the cron (and so this cleanup) waits.
- A request sent again with the same `Idempotency-Key` answers with which task the first one made (`id`, `taskKey`,
  `createdAt`), not the task as it is now. A first attempt that failed after its task was written is found by the
  event's operation, so sending again never makes a second task.

## Wiki

A wiki page's body is up to 1,000,000 characters, and every save that changes its title or text stores the whole
body again as a revision. So that saving in a loop cannot fill the database every project shares, each page keeps
only its newest revisions:

| Limit                        | Max       | Counts                                                                      |
| ---------------------------- | --------- | --------------------------------------------------------------------------- |
| `wikiRevisionsKept`          | 50        | revisions of one page                                                       |
| `wikiRevisionCharactersKept` | 5,000,000 | characters of one page's revision bodies, added up from the newest revision |

- A save that passes either deletes that page's oldest revisions past it, in the same transaction. The newest
  revision (the page's current text) is always kept, so a page always has at least one. Saves are never refused for
  this.
- Revisions deleted this way are gone: they can no longer be compared or restored. A page with more revisions from
  before these limits keeps them until its next save.
- `GET /api/wiki/:pageId/revisions` lists at most the newest 50 revisions, newest first, without their bodies; a
  revision's body is read with `GET /api/wiki/:pageId/revisions/:revisionId`.
- Creating, moving and re-parenting a page read only the project's page ids, parents and places, never the bodies.
- **At most 10,000 pages a project** (`maxWikiPagesPerProject` in `domain/wiki.ts`), as many as its tasks: the tree,
  and every create and move, read all of a project's pages (without bodies), so this bounds what they cost. The
  create use case checks it before it writes (REST and MCP alike; no other way in makes pages): past it the answer
  is `409 { "error": "wiki_page_limit_reached", "limit": "wikiPagesPerProject", "max": 10000 }`. Pages are never
  deleted, so another project makes room. A project that holds more from before (or from a restored backup) keeps
  them; only new pages are refused, and saving an existing page never is. The write counts again as it inserts, in
  one atomic step (`infrastructure/database/within-limit.ts`, the limit passed in from the use case), so pages
  created at the same moment at the limit never take a project past it: the ones that do not fit get the same 409.
- **No list of pages carries their bodies.** `GET /api/projects/:projectId/wiki` gives each page as the tree shows
  it, `{ id, parentPageId, title, revision }`, in the tree's order (position, then the most recently edited first,
  then id). A
  page's slug, body, authors and times come with `GET /api/wiki/:pageId` (MCP `projectflare.wiki.get`); the MCP
  search (`projectflare.wiki.list`) gives them with the first 200 characters of the body as `excerpt`. The list is
  read from `wiki_pages_tree_idx` (migrations 0042 / PostgreSQL 0034), which holds those columns in that order, so
  no page row is read and nothing is sorted: at 10,000 pages it is about 1.5 MB. Until this version, each page in the
  list also carried `projectId`, `slug`, `createdByUserId`, `updatedByUserId`, `createdAt`, `updatedAt` and
  `position` (about 4.2 MB at 10,000 pages), and before that the list without `fields` carried every page's body.
- **Slugs.** A page's slug is made from its title (`wikiSlugFrom` in `domain/wiki.ts`): lower-case letters, digits and
  dashes, accents dropped, at most 94 characters, and `page` for a title with nothing a slug can keep (a Japanese
  title, say). A slug another page of the project has is numbered: `notes`, `notes-2`, `notes-3`. A slug sent on
  purpose (`slug`, up to 200 characters) is made into a slug of at most 100 characters; one another page has is
  `409 wiki_slug_taken`, one with nothing left (`???`, `日本語`) `400 wiki_slug_invalid`. A page keeps its slug when
  renamed or saved, also one older versions made; two pages created at the same instant with the same title can
  still race, and the second then gets `409 conflict`.

## Task lists

A project's board, list, calendar and CSV import, and every subtask write, read the project's task list (the report
reads only the tasks it can name; see below).
What that list costs is bounded, so one editor (or a webhook token, or issues of a linked GitHub repository) cannot
make it run out of the Worker's memory:

- **No descriptions in the list.** `GET /api/projects/:projectId/tasks` gives each task's `description` as null,
  without any part of it (the database does not read the column), and leaves out `externalUrl` and
  `backlogIssueUrl`, which no view of the list shows. The whole task, description and links included, comes on its
  own: `GET /api/tasks/:taskId` (anyone who can see the project; MCP `projectflare.tasks.get`). The app reads it
  when a task is opened or edited, and when the list's hover card opens (kept for opening the task). The search
  (MCP `projectflare.tasks.list`) gives `description` null and the first 200 characters in `description_excerpt`,
  a page of at most 200 tasks at a time (default 50); `query` still matches the whole description. Until this
  version, the search returned whole descriptions, and until the next one the list carried the first 200
  characters as `descriptionExcerpt` and the two links (dropped: 19% of the list's bytes at 10,000 tasks).
- **What a task refers to, by id only.** In the same list each task names its status (`status`), category
  (`categoryId`), milestone (`milestoneId`) and assignee (`assigneeUserId`) by id only: `statusName`,
  `statusColor`, `statusPosition`, `statusIsDone`, `statusIsArchived`, `categoryName`, `categoryColor`,
  `milestoneName` and `milestoneDueOn` are left out, and so is `assigneeName` when the assignee is among the
  project's members. Take them from `GET /api/projects/:projectId/statuses`, `/categories`, `/milestones` and
  `/members` (anyone who can read the list can read these). An assignee the members do not list (someone who left
  the project or the organization) keeps `assigneeName` in the list. A task read on its own, the answer to a change,
  the tasks around a task (`/relatives`), the lists across projects and MCP still carry every name. The app reads
  the four with the list and shows no task before they have come (`useTasks`, `entities/task/api/task-references.ts`).
  At 10,000 generated tasks (node:sqlite / PGlite) a task went from 721 B to 482 B and the list from 7.21 MB to
  4.82 MB (−33%; gzip 164 KB → 143 KB); the server's time stayed about the same (D1 about 95 ms, PostgreSQL about
  240 ms: the members are read alongside the tasks). Until this version the list carried all those fields.
  Whether an assignee is a member is read for the assignees of the tasks sent only, by the keys of their
  memberships (`MemberRepository.listProjectRolesOf`; who counts as a member stays `canOpenProject` in core), so a
  read of the changes grows with the changed tasks, not with the project's members. At 10,000 generated tasks and
  500 members (PGlite, rows read as `pg_stat` counts them) a read of the changes after one write went from 1,524 rows
  to 20 (none changed: 1,520 to 9) and a whole read from 12,024 to 11,519; on D1 the query searches the two
  memberships' primary keys (`test/task-list-changes.test.ts`). The query now runs after the tasks rather than
  alongside them, and not at all when no task sent has an assignee. Until this version every read of the list or of
  its changes read all the organization's members.
- **A task opened by its link does not read the list.** The task's page, and its panel beside the list before the
  list has come, read the task on its own and the tasks around it: `GET /api/tasks/:taskId/relatives` (anyone who
  can see the project) answers `{ "ancestors": [{ "id", "taskKey", "title" }], "children": [...],
  "waitsFor": [...], "blocks": [...] }`: the tasks it is inside (outermost first), its subtasks in the list's order,
  and the tasks of its dependencies on either side, each without its description, `externalUrl` or
  `backlogIssueUrl` (as in the list), but with its status, category, milestone and assignee named. The server walks up the tree with `TaskRepository.treeAround` and reads only those rows
  (`listAround`, `listDependenciesAround`; the tasks waiting for one are found from
  `task_dependencies_depends_on_idx`, `migrations/0044_task_dependency_reverse_index.sql`): the ids from the primary
  key and the subtasks from `tasks_parent_task_id_idx`, with the project checked on the rows found. Given
  `t.project_id = ?` as an indexed condition, SQLite found them from an index on `project_id` alone
  (`tasks_project_change_seq_idx`), and PostgreSQL, given the ids as a JSON list, read the project's tasks: about
  10,040 rows read at 10,000 tasks, now about 40 (`test/task-write-reads.test.ts`; the same holds for a member's
  tasks in MCP search and the member page's open-task counts, from `tasks_assignee_idx`, and for an import's task
  keys on PostgreSQL). A list already in the
  app's cache (the list or the board was open) is used as before. Without it the page shows no ∧ ∨: J or K reads
  the list first, then opens the next or previous task; the dependency dialog reads it when it opens.
- **At most 10,000 tasks a project** (`maxTasksPerProject`). Every way of making a task (REST, MCP, generic
  webhooks, GitHub, CSV import, recurrences) is checked by the use case before it writes, and again by the
  repository's guard in the same transaction as the task (reported back to the use case as a refusal, not an
  error): past it the answer is `409 { "error": "limit_reached", "limit": "tasksPerProject", "max": 10000 }`.
  An import request whose new tasks would pass it is refused as a whole, dry run included. Tasks are never
  deleted one by one, so moving tasks to an archived status does not make room; another project does. On
  PostgreSQL two tasks made at the same moment at the limit may both pass.
- **The list returns at most 10,000 tasks**, in the board's order. A project that holds more (from before the
  limit, or a restored backup) lists the first 10,000, and its subtask checks see only those. The Worker sorts the
  list (`compareTasksInBoardOrder` in `core/domain/task-query.ts`, the same order as the database's): an ORDER BY on
  the status place and the due date, which no index serves, sorted every row in a temporary B-tree. Only a project
  whose task counter (`last_task_number`) is past the limit is sorted by the database, which then decides which
  10,000 are listed: one that holds more, and one that once had more numbers given out than the limit but fewer
  tasks now (listed whole, in the same order). Which path is taken is read from the counter in the same query, so the
  tasks are read once either way (until this version a project over the limit read up to 10,001 tasks unsorted, then
  again sorted: about 40% more rows). `compareTasksInBoardOrder` compares each key once and returns as soon as one
  decides: sorting 10,000 tasks takes about 5 ms, a fifth of what it did.
  The board shows 50 cards a column at first ("show more" adds 50) and the Gantt chart draws only the rows in view,
  so both stay responsive at the limit (docs/design.md, "Responsive").
- **Changes of the task list.** The list's answer gives a cursor in the `x-task-cursor` header, and
  `GET /api/projects/:projectId/tasks?changedSince=<cursor>` (the same permission as the list) answers
  `{ "reset": false, "cursor": "...", "tasks": [...] }`: the tasks written since that cursor (made, changed, moved to
  another status, archived or done, and those a deleted category or milestone was taken from, or whose assignee left
  the organization), in the list's shape and order, and the cursor to ask from next. Take them into the list by id
  (a task's `version` says which of two copies is newer). `{ "reset": true }` asks for a whole read instead: after a
  new project key (every task's key changes), for a cursor ahead of the project (another database, a restored
  backup), for more than 2,000 changes (`maxTaskChangesPerRead`), and always for a project whose task counter is past
  10,000 (its list is its first 10,000 tasks in order, which a change can move in or out of; its list's answer gives
  no cursor). Tasks are never deleted one by one nor moved to another project, so no change takes a task out of the
  list; a write that one day does must reset the project's cursors (`TaskRepository.taskChangeState`). A cursor that
  is not one the server gives is `400 invalid_cursor`. The cursor is a counter of the project's task writes, not a
  time: every write of a task raises `projects.task_change_seq` and gives the task the raised value
  (`tasks.change_seq`) in the same batch or transaction, raised before any task is written, so on PostgreSQL the
  project's row lock orders them and the values commit in order (so a project's task writes on PostgreSQL wait for
  one another, as new tasks already did); two writes at the same clock time, or one that
  commits after a later time was read, are not missed (`migrations/0046_task_change_seq.sql`,
  `migrations-postgres/0038_task_change_seq.sql`, `core/domain/task-changes.ts`). The counter is read before the
  tasks, so a change the read misses is above the next cursor; a task read twice is harmless. The changed tasks are
  found from `tasks_project_change_seq_idx`, so the read grows with the changes, not the project. At 10,000
  generated tasks (node:sqlite / PGlite, this machine under load) one change after a whole read: 482 B in 2–4 ms on
  D1 and 9–21 ms on PostgreSQL, against 4.58 MB in 155–290 ms and 317–500 ms for the whole list. Each task write
  runs one statement more (the counter; a new task's is in the statement that numbers it), and the whole list one
  small read more (the counter, by the project's key). Not told by the changes: a new name of an assignee who is not
  a member (`assigneeName`), until the list is next read whole. Until this version every read was a whole read.

**Flow metrics and reports.** `GET /api/projects/:projectId/metrics` and `GET /api/projects/:projectId/report` group
the status changes by task in one pass, so their work grows with tasks plus changes, not their product. Each reads at
most 50,000 status changes (`maxStatusChanges`): past that it uses the newest ones of the window (for the report's
look past its period, the oldest) and answers `"truncated": true`; otherwise `false`. Metrics consider at most
10,000 tasks: those made in the window or whose status changed in it, three columns each.

The report does not read the project's task list. Core says which tasks a period can name (`reportTaskQuery` in
`core/domain/project-report.ts`): those made in it (a day wider on each side, so a time stored in any form or zone is
in), those whose status changed in it, and those with a due date whose status is not done or archived now (core
passes those status ids) or changed after the period. The repository reads only those, with the columns the report
lists (id, key, title, status, assignee's name, due date, when made), and core narrows them by instant and works the
report out as before. The page sends `?dueBefore=YYYY-MM-DD` (the end of the next period, in the person's own days)
and gets only the open tasks due before that day, the ones it shows; without it every open task with a due date is
listed, as before. At 10,000 tasks (8,000 long finished, 1,000 open with a due date, 50 new in the week) the rows the
database hands back went from 10,002 (7.4 MB, every column of every task) to 1,047 (0.2 MB); the page's answer from
162 KB to 8 KB (`test/report-dependency-reads.test.ts`). The query still walks the project's task rows by
`project_id` to pick them (no join for the others); reading only the picked ones would need indexes on the creation
time and the due date and a UNION of the three kinds. They come in no particular order, so core sorts them in the
board's order (`compareTasksInBoardOrder`) before working the report out: the report's own orders (by creation, due
date) keep it for ties, as they did with the list.

**Dependencies.** `GET /api/projects/:projectId/dependencies` gives each dependency with both tasks' titles and when it
was made (REST and MCP, as before). The app sends `?fields=edges` and gets only the two task ids
(`[{ "taskId", "dependsOnTaskId" }]`, the same order): it shows the titles from the project's task list, so a renamed
task no longer makes it read the dependencies again. At 5,000 dependencies the answer is 294 KB instead of 1.07 MB.

**Project export.** `GET /api/projects/:projectId/export/rows` gives the large kinds (tasks, comments, events, wiki
pages and revisions, attachments) a page at a time (`limit` 1–1000, 500 by default). Pass `next` back as `after` as
it is. A page of any of them reads about its own rows from an index (`migrations/0040_export_paging_indexes.sql`,
`0042_export_paging_indexes_wiki_attachments.sql`), so their export grows with their number, not its square.
Comments come a task at a time and wiki revisions a wiki page at a time: ordered by the task's (page's) id, then by
their own id, and their `next` names both (`["<task id>","<comment id>"]`, `["<page id>","<revision id>"]`, so a page
goes on correctly even if its last row was deleted meanwhile); a bare comment or revision id there is
`400 invalid_export_cursor`. The app sorts them by id again, so `data/comments.json` and `data/wiki_revisions.json`
hold them in id order, as before. Until this version, the API gave comments and wiki revisions in id order and read
all of the project's comments (revisions) for every page; wiki pages and attachments were read in id order the same
way, without an index for it.

## Instance limits

Stored in one row (`instance_settings`, migrations 0028 / PostgreSQL 0020). Without the row, or with a limit left
out, nothing is limited: existing installations behave as before.

| Limit                | Counts                                          | Checked when                                                                         |
| -------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------ |
| `maxProjects`        | projects in the instance                        | a project is created (REST, MCP, the sample project)                                 |
| `maxMembers`         | people who belong to at least one organization  | someone joins an organization (an invitation accepted; joining a second one is free) |
| `maxStorageBytes`    | the size of all attachments                     | an attachment is uploaded                                                            |
| `maxAttachmentBytes` | one attachment (below the built-in limits only) | an attachment is uploaded                                                            |

- Each is checked by the use case that writes (core `limitPolicy`, `application/usecases/limit-policy.ts`, reading
  the settings and counts through the `InstanceSettingsRepository` and `UsagePort` ports in `ports/instance.ts`), so
  every way in (REST, MCP, invitations at sign-in) gets the same check whatever the database. A write is refused
  before it starts when the limit is already used up, and counted again after it: if concurrent writes passed
  together, the one over the limit is undone and refused. The count never stays above a limit; at worst two
  concurrent writes are both refused. The settings themselves (limits, state, reason) are `domain/instance.ts`.
- The answer is `409 { "error": "limit_reached", "limit": "maxProjects", "max": 10 }`.
- An invitation that would pass `maxMembers` is not accepted: the person still signs in, and the invitation stays
  open until there is room. An upload refused by a limit removes the file it stored.
- Lowering a limit below what is used removes nothing: only new writes are refused.

**Setting them.** In managed mode the control plane sets them with its secret (`PROVISIONING_SECRET`):

```txt
GET /api/system/limits                     Authorization: Bearer <secret>
PUT /api/system/limits  { "limits": { "maxProjects": 50, "maxMembers": 25, "maxStorageBytes": 10737418240 } }
```

`PUT` replaces the limits (a limit left out or `null` is removed); unknown names and values that are not whole numbers
≥ 0 are refused (400 `invalid_limits`). Changes apply within seconds on every Worker isolate. A self-hosted
installation's admins see them (and the state) at `GET /api/system/instance`.

## Organizations

Any owner or admin of an organization can create another one (`POST /api/workspaces`), and becomes its owner. So
that one person cannot fill the instance with them, a person may own at most 50 (`maxOwnedWorkspaces`); it is fixed,
not a setting.

- Counted by the use case that creates organizations (`LimitPolicy`): refused before when the person already owns 50,
  and counted again after, so concurrent creations that passed together are undone and refused.
- The answer is `409 { "error": "workspace_limit_reached", "limit": "ownedWorkspaces", "max": 50 }`.
- Every organization the person is an owner of counts, however they became owner. Joining one, or being made owner
  of one, is never refused; a person who owns more (from before the limit) keeps them.
- Signing in and listing organizations (`/api/me`, `/api/workspaces`) read only the person's own memberships, in one
  query, so their cost does not grow with the number of organizations in the instance.

## Automation limits

Automation rules can react to each other's changes (`cascade`), so without limits one task edit could fan out
into a number of changes that grows with the cube of the number of rules, filling the queue and the database that
every project of the instance shares. Two kinds of limit stop that. They are fixed, not settings, and set well above
what a project uses.

**When a rule is saved** (`automationRuleLimits`), per project:

| Limit            | Max | Counts                                                                      |
| ---------------- | --- | --------------------------------------------------------------------------- |
| `enabledRules`   | 50  | rules that are on                                                           |
| `cascadingRules` | 10  | rules that are on and also react to changes made by automations (`cascade`) |
| `actionsPerRule` | 10  | the actions of one rule                                                     |

- Checked in core where every rule is stored (`saveAutomationRule`, `usecases/manage-automations.ts`), whatever the
  database; counted again after the write, and undone if concurrent saves passed together.
- The answer is `409 { "error": "automation_limit_reached", "limit": "enabledRules", "max": 50 }`.
- Only turning a rule on (or making it cascade) is refused: rules that are off are not counted, and a rule that is
  already counted can still be edited, turned off or deleted. A project that has more (from before the limits, or a
  restored backup) keeps them; the budget below still bounds what they do.

**What a rule may hold.** A rule is rebuilt from the keys it may have; anything else it is sent with is dropped, and
each part is checked as a value object (400 with the part as `field`, e.g. `actions[0].title`):

| Part                           | Limit                                                                 | Code                                         |
| ------------------------------ | --------------------------------------------------------------------- | -------------------------------------------- |
| name                           | 120 characters, trimmed, not blank                                    | `automation_name_required`, `value_too_long` |
| `enabled`, `cascade`           | `true` or `false` (left out: on, not cascading); `"false"` is refused | `invalid_field`                              |
| trigger `field`, `from`, `to`  | 100 characters, one line                                              | `invalid_automation_trigger`                 |
| condition `value`              | a string of 200 characters, or a list of at most 100 of them          | `invalid_automation_conditions`              |
| status or user an action names | 200 characters                                                        | `invalid_automation_actions`                 |
| notify `title` / `body`        | 200 / 10,000 characters, as any notification                          | `invalid_automation_actions`                 |
| webhook `url`                  | public https, 2,000 characters; stored trimmed                        | `invalid_automation_actions`                 |

Rules saved before these checks keep loading and running as they are; they are rebuilt the next time they are saved.
A notify action's text is filled in for each task and then cut to 200 / 10,000 characters (a long task title can make
it longer); one that comes out blank uses the rule's name.

**When rules run** (`automationBudget`): every change an automation makes carries the operation that started the
chain (a person's change, a webhook, an import, a recurrence, or a task found overdue). Before a rule's run starts,
its actions (task changes, notifications and webhooks alike) are counted against two budgets:

| Budget         | Max    | Counts the automation actions caused by                                       |
| -------------- | ------ | ----------------------------------------------------------------------------- |
| `perChange`    | 50     | one task's change, through every cascade                                      |
| `perOperation` | 10,000 | one operation, all its tasks together (a bulk change of 100 tasks, an import) |

- A run whose actions do not fit is not started: it is recorded as **skipped** in Recent runs, with the reason
  `automation_budget_exceeded`. No more runs start for that change (or operation) after that; runs already started
  finish, and a retry of a failed run goes on.
- So one request causes at most 50 automation actions per task it changes, and at most 10,000 in all: a bulk change of
  100 tasks at most 5,000, however the rules are set up. Each of those can make the project's rules be evaluated
  once more, so the work is bounded by those numbers times `enabledRules`.
- The counts are kept in `automation_budgets` (migrations 0033 / PostgreSQL 0025), one row per change and per
  operation; the hourly cron deletes rows older than a week. They are not in backups.
- The depth limit stays: an automation change made 3 steps after a person's is not evaluated.

## Scheduled work

The hourly cron (`scheduled()` in `worker.ts`, its steps in `scheduled-work.ts`) does background work for every
project of the instance at once, so each of its steps is bounded and projects take turns: one project, however many
recurrences or overdue tasks it has, cannot hold up the others. The numbers are fixed, not settings.

**Order.** Undelivered outbox and GitHub work, cleanup (AI Activity past keeping included), due recurrences, stalled automation runs, overdue
tasks, then the check for a new official release, which asks GitHub at most once a day
([updates.md](./updates.md#what-the-check-reads-and-keeps)), and last the opt-in version report, at most one a day
and only after an admin's yes ([operations.md](./operations.md#version-report)); it may wait up to five minutes
before it sends, which is why nothing comes after it. A step that fails is logged and the next one still runs; recurrences come before the two automation steps,
which may wait on webhooks when there is no queue.

**Recurrences** (`recurrenceLimits` in `manage-recurrences.ts`):

| Limit               | Max | Counts                                             |
| ------------------- | --- | -------------------------------------------------- |
| `perProject`        | 100 | recurrences a project has, paused ones too         |
| `perCronPass`       | 500 | due recurrences one cron pass sends                |
| `perProjectPerPass` | 100 | due recurrences of one project one cron pass sends |

- Creating one more answers `409 { "error": "recurrence_limit_reached", "max": 100 }`. Counted again after the write,
  and undone if concurrent creates passed together. A project that already has more (a restored backup) keeps them.
- In a pass, projects take turns: every project's earliest due recurrence, then every project's second, and so on.
  What a pass does not reach is due in the next one, an hour later; occurrences in between are recorded as missed
  (`docs/recurring-tasks.md`, 7).

**Overdue tasks** (`overdueScanLimits` in `domain/automation.ts`), for projects with an enabled `task.overdue` rule:

| Limit        | With a queue | Without (inline) |
| ------------ | ------------ | ---------------- |
| `perPass`    | 5,000        | 100              |
| `perProject` | 1,000        | 20               |

- Each open overdue task (open: core `isOpenTask`, docs/architecture.md "Open Tasks") is sent once for its due date: `automation_overdue_checks` (migrations 0036 / PostgreSQL 0028) records the due date and the task's `updated_at` it was sent for. It is sent again only when its due date
  or the task changes, or when an overdue rule of its project is saved (made, turned on or edited). Each rule's run
  for (task, due date) still happens at most once.
- In a pass, projects take turns as for recurrences; what a pass does not reach is sent in the next one.
- A run that fails is retried by the queue (`max_retries`); after that, from Recent runs. The cron no longer evaluates
  the same overdue task every hour.
- Without a queue, each inline step (overdue tasks, stalled runs) also stops starting new evaluations after 3 minutes
  (`inlineCronBudgetMs`) and leaves the rest for the next pass.
- The records are not in backups: after a restore, overdue tasks are sent once more, and their runs keep each rule's
  actions from happening twice.

**AI Activity** (`aiActivityRetention` in `domain/ai-activity.ts`): sessions not heard from for 90 days go with their
activities, at most 200 a pass, oldest first; kept keys of deleted sessions older than 90 days likewise. What a pass
does not reach goes in the next one (docs/ai-activity.md "Retention and deletion").

**Stalled automation runs** (`stalledRunLimits` in `domain/automation.ts`): a run left `running` by a worker that
stopped is sent again once its lease runs out, at most 50 a pass, oldest first. Runs that can never go on are ended
first, so they cannot fill that page: those of a rule that was turned off (or deleted) are recorded as **skipped**
(`automation_rule_disabled`), those whose task was deleted or moved to another project as skipped
(`automation_task_gone`), and those whose worker stopped 10 times as **failed** (`automation_run_stalled`; they can
be retried from Recent runs).

## Read-only

An instance can be made read-only, for a migration, a backup, a move or before it is stopped.

| Way in   | While read-only                                                                                                                                                                                                                                                                                                                                                                   |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| REST     | `GET` works, exports included. Any change answers `503 instance_read_only`, except `PUT /api/system/state` (to resume) and `POST /api/projects/:projectId/export` (which starts an export). Nothing is written to the audit log, refusals included.                                                                                                                               |
| MCP      | Only the reading tools are listed and callable, whatever the token allows. A write tool's call is refused (`token_read_only`) and not audited.                                                                                                                                                                                                                                    |
| CLI      | `/api/cli/` ([api-cli.md](api-cli.md)): `GET` works; any change answers `503 instance_read_only` and is not audited.                                                                                                                                                                                                                                                              |
| Webhooks | GitHub and generic webhooks answer 503, so the sender delivers them again later; nothing is stored.                                                                                                                                                                                                                                                                               |
| Cron     | Does nothing.                                                                                                                                                                                                                                                                                                                                                                     |
| Queue    | Work the database still holds is acknowledged and redone after (the outbox, due recurrences, the overdue scan, by cron); other messages are retried after 5 minutes. A read-only period longer than `max_retries` × 5 minutes sends those to the dead-letter queue, where they are kept in `queue_failures` and can be retried ("Failed Queue Messages" in `docs/operations.md`). |
| Sign-in  | Writes nothing: people who already have a user sign in and read; someone new gets `503 instance_read_only` until the instance is active again, and invitations are accepted after.                                                                                                                                                                                                |

**Audit log.** Nothing at all is written to it while the instance is read-only, from any way in (REST, MCP, API
tokens, announcements, onboarding, system updates, sign-in): every entry is inserted only if the instance is not
read-only at that moment, so a backup's counts do not move. Refusals made while read-only are therefore not in it.

**Switching.** A self-hosted installation's admins: `PUT /api/system/state { "state": "read_only", "reason": "…" }`
and `{ "state": "active" }`. In managed mode only the control plane, with its secret, at the same path; the
instance's own admins are refused (403 `managed_by_control_plane`).

## Stopping is not deleting

Read-only and limits never delete customer data. Taking an instance out of service is the operator's sequence:

1. Make it read-only.
2. Take what must be kept: the project exports (`POST /api/projects/:projectId/export`, then `GET /api/projects/:projectId/export/rows…`) or a backup (see
   `docs/operations.md`), while reads still work.
3. Deleting the data and the resources (Worker, D1, R2, queues) is done by the operator or the control plane with
   Cloudflare's own tools, after its own retention and confirmation rules. ProjectFlare has no endpoint that deletes
   an instance.

Resuming is `PUT /api/system/state { "state": "active" }`; background work catches up as described above.
