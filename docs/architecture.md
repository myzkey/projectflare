# Architecture

ProjectFlare follows a Clean Architecture style adapted for Cloudflare Workers.

## Layers

```txt
apps/
  web/                             # Vite + React admin client (Feature-Sliced Design, below)
packages/
  admin/                           # the browser's API client and the types of its requests and answers
  ui/                              # @projectflare/ui: every component, and the only place Tailwind is written
  cli/                             # the projectflare command-line client (Node.js), docs/cli.md
  core/                            # domain, application use cases, ports; the MCP protocol and tool schema (mcp-api)
  cloudflare/                      # the Worker: entry points, presentation (HTTP, MCP, queue, cron), D1/PostgreSQL/R2/Queue adapters
  plugin-api/                      # definePlugin API and plugin author surface
  plugins/                         # first-party plugins
```

## Dependency Direction

```txt
apps/web -> /api/*
apps/web -> packages/admin
apps/web -> packages/ui
apps/web -> packages/core/domain/*        # rules and limits only (below)
packages/admin -> packages/core/domain/*  # types only: the unions and shapes its types share with core
packages/cloudflare -> packages/core
packages/cloudflare -> packages/plugin-api
packages/cloudflare -> packages/plugins
packages/plugins -> packages/plugin-api
packages/plugin-api -> packages/core/domain/*
packages/core/application -> packages/core/domain
packages/core/application -> packages/core/ports
packages/cloudflare/infrastructure -> packages/core/ports
packages/cli -> /api/cli/*          # an external client: imports no other package, none imports it
```

Domain and application code must not depend on `Request`, `Response`, D1, R2, Queues, Wrangler, or Cloudflare-specific bindings.
`test/backend-imports.test.ts` checks that every file in `packages/core/src` imports nothing from outside core, not
even a type or a package (static, dynamic and side-effect imports alike), that the domain imports nothing from the
ports or the application, that core names none of the transport's or the browser's globals (`Request`, `Response`,
`fetch`, `window`, ...), and that infrastructure imports nothing from presentation. `packages/core/tsconfig.json`
(part of `pnpm typecheck`) checks core with the standard library and the DOM's types only, so a Workers global (D1,
R2, KV, queues, `ExecutionContext`) or a Node.js one does not compile there. `test/architecture.test.ts` checks that
the browser's code (`apps/web`, `packages/admin`, `packages/ui`) takes only `@projectflare/core/domain/*` from core.
What it takes is rules and limits, so that the screen and the server cannot disagree: the role checks
(`hasProjectRole`, `isWorkspaceAdmin` in `entities/project/model/permissions.ts`), open and overdue tasks
(`isOpenTask`, `isOverdue`), a status change's progress (`progressAfterStatusChange`), task keys and project keys,
the CSV import's values, recurrences' next dates, and every field's maximum length (`taskTextLimits`,
`projectNameMaxLength`, ...). `packages/admin/src/types.ts` takes core's closed unions and a few shared types (`ProjectRole`,
`TaskPriority`, `AutomationCondition`, ...); the other object shapes there are the JSON the API answers and are kept by hand.

Presentation code (`packages/cloudflare/src/presentation`) parses the transport and calls use cases; it runs no SQL.
It takes a use case's ports from the composition root (`packages/cloudflare/src/infrastructure/adapters.ts`), and
from `infrastructure/database` only `withDatabase`, the database error translation (`constraint-errors.ts`) and the
schema state for health checks (`createSchemaStatus`): never Kysely, `database()`, the schema's row types, a
repository's factories or query functions, or `hasDatabase`. Reads that look like they belong to no use
case (the audit log page, a project's GitHub events and automation runs, the recurrence that made a task, which
organization an audited route belongs to, a token caller's user) are thin core query use cases, so their limits and
visibility rules live in core. `test/backend-imports.test.ts` enforces this.

Every factory of the composition root is the SQL repository's: there is one implementation of each port. A Worker
without a database (a lost binding, `wrangler dev` without D1) answers every request that needs one with
`503 database_required` (`requireDatabase` in `adapters.ts`): at sign-in once the caller is known, before the GitHub
and generic webhooks, and when a token is checked (`/api/cli/`, `/mcp`). `/api/health` still answers, and
`/api/health/ready` reports the database `missing`. Only the composition root, the schema status (health reports
whether a database is configured) and managed mode (which requires its database) read `hasDatabase`.

The React client is built by Vite into `dist/client` and served through the Worker assets binding. API routes remain under `/api/*`.

This is intentionally a small pnpm workspace inspired by EmDash's package-oriented layout: core behavior is portable, while Cloudflare-specific code sits in a dedicated adapter package.

Deployment follows EmDash's Wrangler-first model. `wrangler.toml` owns Worker bindings for D1, R2, Queues, and assets, while pnpm scripts wrap build, migration, and deploy commands. Terraform and setup shell scripts are optional operator choices, not part of the default ProjectFlare architecture.

ProjectFlare borrows EmDash's strongest architectural ideas for its project-management domain:

- first-party plugins are authored through `definePlugin()` in `packages/plugin-api`
- plugin manifests declare capabilities, hooks, routes, settings, and storage before installation
- future third-party execution can swap the host runtime for Cloudflare Dynamic Worker isolation
- agent/MCP tools are described in core with explicit required capabilities

## The Worker

```txt
packages/cloudflare/src/index.ts                       # the Worker's module: exports presentation/http/worker.ts
packages/cloudflare/src/presentation/http/
  worker.ts                  # fetch, queue and scheduled; the order of the checks; apiHandlers
  access-control.ts          # the route table: every /api route and its operation, deny-by-default
  <area>-routes.ts           # one area's handlers (projectRoutes, taskRoutes, ...), merged into apiHandlers
  cli-routes.ts              # /api/cli/: the routes a token may call (cliRoutes)
  token-auth.ts              # the one bearer-token reader and authenticator, for /api/cli/ and /mcp
  route-audit.ts             # the audited writes (auditedWrites) and the one recorder, for REST, /api/cli/ and MCP
  request-body.ts, request-guards.ts, request-limits.ts, paging.ts, responses.ts   # the transport's checks
  webhook-intake.ts          # GitHub and generic webhooks, answered before sign-in
  backup-routes.ts, health.ts, diagnostics.ts, instance-routes.ts
  queue-consumer.ts          # the queue's messages
  scheduled-work.ts          # the hourly cron's steps
packages/cloudflare/src/presentation/mcp/              # /mcp: the JSON-RPC route and the tool executor
packages/cloudflare/src/presentation/jobs/             # the task flows' ports, the automation and recurrence runners
packages/cloudflare/src/presentation/actions.ts        # what REST shares with MCP and the background jobs
packages/cloudflare/src/presentation/*-presenter.ts    # an entity -> the JSON clients read
packages/cloudflare/src/infrastructure/adapters.ts     # the composition root: every use case's ports
```

- `worker.ts` holds the entry points and the order a request is checked in (docs/security.md, "Order of the
  Checks"), never a route's handler: a new route is a key in `access-control.ts` and a handler in its area's
  `*-routes.ts`. `test/access-control.test.ts` checks that no route is handled by two modules and that every route
  has exactly one handler; the compiler checks that none is missing (`satisfies Record<ApiRoute, RouteHandler>`).
- MCP and the background jobs import no HTTP route module (`worker.ts`, `*-routes.ts`): what they share with REST is
  in `actions.ts`, in `presentation/jobs/` or in core (`test/backend-imports.test.ts`).

## Backend Slices

Every aggregate takes the same path:

```txt
packages/cloudflare/src/presentation/http/<area>-routes.ts, presentation/actions.ts, presentation/mcp/mcp-executor.ts
  -> packages/cloudflare/src/presentation/<aggregate>-presenter.ts   (entity -> the JSON clients read)
  -> packages/core/src/application/usecases/*.ts                    (the flow, limits, who may see what)
    -> packages/core/src/domain/*.ts                                 (entities, value objects, pure rules)
    -> packages/core/src/ports/*.ts
      <- packages/cloudflare/src/infrastructure/database/repositories/*-repository.ts   (one Kysely implementation, D1 and PostgreSQL)
        -> .../repositories/*-mapper.ts                              (rows <-> entities)
```

| Aggregate                                         | Presenter                                                                          | Mappers                                                                   |
| ------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Tasks and a project's statuses                    | `task-presenter.ts`                                                                | `task-mapper.ts`, `task-status-mapper.ts`, `overdue-task-mapper.ts`       |
| Comments and dependencies                         | `task-collaboration-presenter.ts`                                                  | `task-collaboration-mapper.ts`                                            |
| History, timeline, report                         | `task-history-presenter.ts`                                                        | `task-event-mapper.ts`                                                    |
| Projects, milestones, categories, project members | `project-presenter.ts`                                                             | `project-mapper.ts`, `milestone-mapper.ts`, `task-category-mapper.ts`     |
| Organizations, members, invitations               | `workspace-presenter.ts`                                                           | `workspace-mapper.ts`, `invitation-mapper.ts`                             |
| Wiki pages, revisions; attachments                | `wiki-presenter.ts`, `attachment-presenter.ts`                                     | `wiki-mapper.ts`, `attachment-mapper.ts`                                  |
| Inbox                                             | `inbox-presenter.ts`                                                               | `inbox-mapper.ts`                                                         |
| Automations and their runs                        | `automation-presenter.ts`                                                          | `automation-mapper.ts`                                                    |
| Webhook endpoints and events; notifications       | `webhook-presenter.ts`, `notification-presenter.ts`                                | `webhook-mapper.ts`, `notification-mapper.ts`                             |
| API tokens; the audit log                         | `api-token-presenter.ts`, `audit-log-presenter.ts`                                 | `api-token-mapper.ts`, `audit-log-mapper.ts`                              |
| Saved views, task templates, recurrences          | `saved-view-presenter.ts`, `task-template-presenter.ts`, `recurrence-presenter.ts` | `saved-view-mapper.ts`, `task-template-mapper.ts`, `recurrence-mapper.ts` |
| GitHub repositories; plugins                      | `github-repository-presenter.ts`, `plugin-presenter.ts`                            | `github-repository-mapper.ts`, `plugin-mapper.ts`                         |

- **Entities are the domain's.** camelCase fields, real booleans (`isDone`, `enabled`, ...), dates as `CalendarDate`,
  URLs as `HttpUrl`, slugs as `WikiSlug`; what only a read adds (an organization's name, counts, `myRole`) is
  optional, left out of an entity made and not yet read back. The update patches and read models (`StatusChange`,
  `MetricsTask`, `ProjectReport`, ...) are camelCase too. History events, automation conditions and notification
  templates keep their stored field names (`due_on`, `assignee_user_id`, ...): `taskFieldKeys` maps them to the
  entity's properties. `test/backend-imports.test.ts` checks every type in `packages/core/src/domain` and `ports`
  for snake_case fields against an explicit list of what is still named after columns or another format (GitHub's
  webhook payload, system updates and deployments), and that no flag there is a number.
- **The mappers are the only places that know the columns**, for D1 and PostgreSQL alike (flags as 0/1, tags and
  other lists as JSON text, counts PostgreSQL may give as text read as numbers). JSON that core only stores and hands
  on stays the text it was saved as (`WebhookEndpoint.mappingJson`, `WebhookEvent.payloadJson`,
  `InstalledPlugin.capabilitiesJson` / `settingsJson`, `AuditLogRecord.metadataJson`). `task-event-mapper.ts` is the
  only place that knows `task_events`' columns; `infrastructure/task-event-json.ts` the only one that knows the JSON
  an event travels in with its follow-up work (the outbox's payload, an automation's queue message, the message a run
  keeps), which keeps snake_case names so that rows and messages written before and after a deploy read the same.
- **The presenters give the JSON clients read**: snake_case keys and the flags as they always were (`enabled` 0 or 1
  for webhook endpoints, notification channels and plugins, `true` / `false` for automation rules; `is_done` /
  `is_archived` / `is_review` 0 or 1), then REST's `json()` camelCases every key. MCP answers, webhook, queue and outbox bodies and
  the persisted rule JSON keep their shape; GitHub's webhook payload keeps GitHub's names. The project export and
  backups send the tables' rows as they are (their file format). `test/remaining-entities-rest.test.ts` pins the
  REST answers (file snapshots in `test/__snapshots__/remaining-entities-rest/`).

Task flows (creating, changing and commenting on tasks, and running automations):

```txt
packages/cloudflare/src/presentation/http/task-routes.ts      (REST)
packages/cloudflare/src/presentation/http/webhook-intake.ts   (webhooks; GitHub events from the queue too)
packages/cloudflare/src/presentation/mcp/mcp-executor.ts     (MCP)
  -> packages/cloudflare/src/presentation/actions.ts         (reads a body's fields, camelCase or snake_case, with `field`)
    -> packages/core/src/application/usecases/task-flow.ts   (save with history, then ask for the follow-ups)
packages/core/src/application/usecases/task-follow-ups.ts    (notification, inbox, plugin hook, automations)
  -> packages/core/src/application/usecases/run-automations.ts
    -> packages/core/src/application/usecases/task-flow.ts   (an action changes the task as people do)
packages/core/src/application/usecases/deliver-outbox.ts    (send on, do once, retry, redeliver the outbox)
  -> packages/core/src/application/usecases/task-follow-ups.ts
packages/core/src/ports/task-flow.ts, packages/core/src/ports/outbox.ts
  <- packages/cloudflare/src/presentation/jobs/task-flow.ts (builds every port; queue or inline)
```

- The flows decide the order of the side effects; the ways in only read their input. A new way in (a queue
  message, recurring tasks, an import) calls `actions.ts` or the flow, never an HTTP module.
- `actions.ts` holds only what REST shares with MCP or the background jobs (projects, tasks, comments,
  dependencies, wiki pages, project notifications). What only a REST route does is in that route's `*-routes.ts`
  file, beside its handler.
- `presentation/jobs/task-flow.ts` is the one place that builds these ports, for HTTP, MCP, the queue and
  the cron. Nothing in the backend imports a module of its own dynamically, and its imports have no cycle
  (`test/backend-imports.test.ts`).

Lists and searches read what they show:

- `GET /api/projects/:id/wiki` lists the pages with only what the tree, its filter, the breadcrumbs and the
  editor's parent picker use: `id`, `parentPageId`, `title`, and `revision` (which a restore sends back)
  (`?fields=summary`, which the web app sends, gives the same). `WikiRepository.listPageTree` reads them from
  `wiki_pages_tree_idx`, an index in the list's order that holds those columns. The open page, with its slug and
  body, is read with `GET /api/wiki/:id`. No repository method lists pages with their bodies; the filter in the
  tree matches titles, and searching bodies is the MCP search (`WikiRepository.searchPages`).
- The report (`GET /api/projects/:id/report`) reads only the tasks its period can name, with the columns it lists
  (`listReportTasks`, chosen by core's `reportTaskQuery`), and the page asks for the open tasks due before the end of
  the next period only (`?dueBefore=`). The app reads the dependencies without titles (`?fields=edges`) and shows
  them from the task list (docs/limits.md).
- `GET /api/projects/:id/tasks` gives the whole list once and, in `x-task-cursor`, where it stands in the project's
  task writes; `?changedSince=<cursor>` then gives only the tasks written since (`TaskRepository.listChangedSince`,
  from `tasks_project_change_seq_idx`), or `{ reset: true }` when a whole read is needed. Core decides which cursors
  can be followed (`domain/task-changes.ts`, `listProjectTaskChangesUseCase`); the repositories raise the counter in
  every batch that writes tasks (`infrastructure/database/task-changes.ts`) and return the rows (docs/limits.md,
  "Changes of the task list").
- The web app's page tree (`entities/wiki-page/lib/page-tree.ts`) is built in one pass over the pages, and the list
  draws only the children of open pages. Pages start closed; the open page and the pages above it are opened when
  it changes (closing one afterwards is kept), so a 10,000-page wiki draws its top level and the way to the page
  being read, not every page.
- The MCP task and wiki searches filter, sort and page in SQL (`TaskRepository.search`, `WikiRepository.searchPages`,
  terms in `core/domain/task-query.ts`), with a cursor on the list's own order, and return the first 200 characters
  of each description or body, never the whole. Text is compared in lower case for
  A–Z only (`lower()` on D1, `lower(... COLLATE "C")` on PostgreSQL), so both databases give the same results.
- The list across projects (my tasks, the roadmap, ⌘K) does not select descriptions.
- The board, Gantt chart and roadmap still load every task of a project: they need all of them, and saved views
  filter on the page.

Attachment use cases validate image and lightweight video uploads and keep ownership rules in core. The database stores metadata and R2 stores object content.

Generic webhooks (`presentation/http/webhook-intake.ts` -> `handle-generic-webhook.ts` -> `ports/generic-webhook.ts`): the use case owns the flow:

- resolve the endpoint (the legacy project URL only when `GENERIC_WEBHOOK_PROJECT_URLS=true`)
- verify the token before the body is parsed
- apply mapping
- create task
- record webhook event
- enqueue or create notification

Webhook event lifecycle (GitHub deliveries and generic webhook events):

```txt
packages/cloudflare/src/presentation/http/webhook-intake.ts   (signature check, transport parsing)
  -> packages/core/src/application/usecases/webhook-events.ts
    -> packages/core/src/domain/webhook.ts                  (WebhookEvent state machine, retention, limits)
    -> packages/core/src/ports/webhook-events.ts
      <- packages/cloudflare/src/infrastructure/database/repositories/webhook-event-repository.ts
```

- The domain defines the statuses (queued → processing → processed / skipped / failed) and each change as a
  `WebhookEventTransition`: what it sets and from which statuses it may be made (a consumer takes an event that is
  not finished and not held, or held past the lease; a redelivery of a finished event does nothing; a failed one is
  queued again). `applyWebhookEventTransition` is the rule as a pure function; the repository applies the same
  transition as one conditional UPDATE, so of two consumers only one takes an event.
- The use cases own the flow: `receiveGitHubDeliveryUseCase` (kept once per delivery id, queued or processed at
  once, kept for the cron when the queue refuses it), `processGitHubEventUseCase` (claim, busy, finished, failure),
  `retryWebhookEventUseCase` (the project's own failed GitHub events only), `resendUnsentGitHubEventsUseCase`,
  `listWebhookEventsUseCase` and `purgeWebhookEventsUseCase` (retention). A generic webhook keeps and finishes its
  events through the same transitions (`keepWebhookEvent`, which also trims an endpoint to its newest events).
- The repository only persists: insert once per sender's id, conditional transitions, lists and deletes. Every
  time it writes (received, taken, finished) is one the use case read from its `Clock`.

GitHub webhook processing:

```txt
packages/cloudflare/src/presentation/http/webhook-intake.ts, queue-consumer.ts
  -> packages/core/src/application/usecases/webhook-events.ts
  -> packages/core/src/application/usecases/process-github-webhook.ts
    -> packages/core/src/domain/github.ts
    -> packages/core/src/ports/github-sync.ts
      <- packages/cloudflare/src/infrastructure/database/repositories/github-sync-adapter.ts
```

- Statuses are each project's own, so GitHub finds them by kind: a closed issue or a merged pull request moves
  the task to the project's first done status; an open issue keeps open work where it is (else the first open
  status); an open pull request moves it to the project's first open status flagged as review (`isReviewStatus`), whatever its id or name; without one, open work stays where it is. A pull request
  closed without merging changes nothing.
- A pull request moves only the tasks of the issues it closes, read as GitHub reads closing keywords (`Fixes #12`,
  `Closes owner/repo#12`, `Resolves https://github.com/owner/repo/issues/12`; also close/closed, fix/fixed,
  resolve/resolved, with an optional colon). Only issues of the pull request's own repository count, and only the
  task in the project that repository is linked to moves: never a task in another project or of another
  repository. Mentions without a keyword, and text in HTML comments, fenced code blocks or inline code, are ignored.
- Only pull requests whose author is the repository's `OWNER`, a `MEMBER` of its GitHub organization or a
  `COLLABORATOR` (GitHub's `author_association`) move tasks; for anyone else the event is skipped
  (`untrusted_pull_request_author`). When an outsider's pull request is merged into the default branch, GitHub
  closes the issues it names itself, and that `issues` event finishes the task.
- Which events: `closed` with `merged` (done, with the text as it was merged); `opened`, `reopened`,
  `ready_for_review` and `edited` of an open pull request that is not a draft (review). Any other action, and
  every event of a merged pull request after the merge (an edited text), changes nothing. An open pull request
  never moves a task that is in a done status.
- Changes go through the app's task update (`updateTask`, source `webhook`), so they are in the task's history,
  set or clear the completion time and run automations.

Slack, generic webhook, and Lark-compatible outbound delivery are provider-shaped infrastructure concerns. Core use cases create app notifications and request delivery through ports, without knowing about `fetch` or Slack block payloads.

Cloudflare Access user bootstrap also lives outside the Worker handler:

```txt
packages/cloudflare/src/infrastructure/cloudflare/identity/access-user.ts
```

Plugin runtime:

```txt
packages/plugins/src/*
  -> packages/plugin-api/src/definePlugin
packages/cloudflare/src/infrastructure/cloudflare/plugins/builtin.ts
  -> packages/core/src/domain/plugin.ts
  -> packages/core/src/ports/plugins.ts
```

MCP / agent schema:

```txt
packages/core/src/mcp-api/schema.ts     # the tool descriptors: names, input schemas, required access
packages/core/src/mcp-api/protocol.ts   # JSON-RPC over Streamable HTTP, stateless
  <- packages/cloudflare/src/presentation/mcp/mcp-route.ts, mcp-executor.ts
```

The MCP descriptors intentionally live in core because they are a product contract, not an implementation detail of the Cloudflare Worker.

React admin UI, laid out with [Feature-Sliced Design](https://feature-sliced.design):

```txt
apps/web/src/app/        # providers (TanStack Query, i18next, nuqs) and the router
apps/web/src/pages/      # one slice per page, e.g. projects, overview, tasks (list + board), task, plan, wiki, integrations, plugins
apps/web/src/widgets/    # composed blocks, e.g. app-layout, task-list, task-board, task-detail, activity-feed, gantt-chart
apps/web/src/features/   # user actions, e.g. change-task-status, edit-task, add-comment, link-tasks, edit-wiki-page, ...
apps/web/src/entities/   # business data, e.g. task, project, comment, attachment, notification, wiki-page, dependency, integration, plugin
apps/web/src/shared/     # api (client + query client), i18n (typed adapter), routing, lib (dates, toast, pwa)
packages/ui/src/<component>/  # The only place Tailwind is written: layout, typography, controls, shell, editor
packages/admin/src/*          # API client and the types of its requests and answers
```

- A layer imports only from the layers below it (`app → pages → widgets → features → entities → shared`), and another slice only through its `index.ts`. Entities that need each other use `entities/<slice>/@x/<consumer>.ts`. `test/architecture.test.ts` checks these rules.
- Each slice owns its server state as TanStack Query hooks in `api/` (`useTasks`, `useUpdateTask`, ...). Everything loaded for a project has a key starting with `["projects", projectId]`, so a mutation can reload the project with one invalidation. The third element names the kind of data (`"tasks"`, `"task-timeline"`, `"metrics"`, ...): those names are in one table, `shared/api/query-keys.ts` (`projectSegment`, `projectQueryKey`), because a slice invalidates keys other slices own; no slice types one by hand (`test/query-keys.test.ts`). Task changes do not: the answer to a change carries the saved task, and `entities/task/api/task-cache.ts` puts it into the project's task list (where the list's order puts it now), the task's own read and the lists across projects, so the project's whole list (up to 10,000 tasks) is not read again. The list names each task's status, category, milestone and assignee by id only; `useTasks` names them from the project's statuses, categories, milestones and members, read with it (`entities/task/api/task-references.ts`, `model/task-references.ts`), joins each task once while those stay the same, and gives no task before they have come, so views read the same fields as on a task read on its own. The cache keeps the list as the server sent it; the order a saved task takes in it comes from the cached statuses. What the saved task cannot tell is refreshed: the task's timeline, the categories or milestones a name may have made, and the sidebar's counts and "my open tasks" when a status, assignee or due date changes (or a task is made). Totals (metrics, the report, milestone and category counts, notifications, automation runs) are marked stale and read again when next shown. The list is read again only after a failed change (a bulk change can fail halfway), or when an answer is not a whole task: the project is then reloaded as before. Changes made by automations after the answer show when the list is next read. Once the list has been read whole, a read of it is a read of its changes (`entities/task/api/task-list-changes.ts`, docs/limits.md "Changes of the task list"): the list's answer gives a cursor (`x-task-cursor`), and each later read (an invalidation after an import, a category or milestone change, another person's or an automation's change shown on the next read, a reconnect, the list going stale) asks for `?changedSince=<cursor>` and takes the tasks written since into the cached list: each replaced unless the cache holds a newer version (`listedTask`), new ones added, the whole sorted again by the list's order with the cached statuses. Unchanged tasks keep their objects. It reads the list whole when there is no cached list or cursor, when the server answers `reset`, when the changes would make the list longer than 10,000 tasks, after a failed change put the list back to its copy from before (`forgetTaskListCursor`), and after a status is changed (the list's order starts with the status place, which no task's change tells). The cursors are kept per query client and project, and a read cancelled on its way (a change that starts cancels the list's reads) leaves its cursor as it was. Failed requests show in the app's toast (`shared/lib/notify.ts`). Some changes show before the server has them (a task's new status, a card moved on the board): while any change is on its way, leaving the page (reload, close, another site) asks first, since the browser would cancel the request and lose the change (`shared/api/query-client.ts`). The reload of what the change touched that follows does not count.
- Moving a task (status, priority, dates, board drag) updates the cache first and rolls back if the request fails.
- The first screen loads only what it needs. Pages opened less often (settings, wiki, plan, roadmap, integrations, ...) are `lazyPage`s (`shared/lib/lazy-page.ts`) in `app/router.tsx`, and so are the task page and the task panel beside the list and board: they load when first shown, and all of them once the browser is idle. Code a lazy page alone uses stays out of the first chunk only if nothing the first screen loads imports its slice; `@projectflare/ui` declares `sideEffects` (only its stylesheet has any), so the components no first-screen page uses (the Gantt chart) go to the chunks that use them. The Markdown renderer and editor load with the first text or editor shown. The sidebar's task counts come from `GET /api/workspaces/:id/task-figures` (counted in the database), not from the tasks; the cross-project task list leaves out descriptions. A task opened by its link (its page, or its panel before the list has come) reads the task and the tasks around it (`GET /api/tasks/:taskId/relatives`) instead of the project's list, unless the list is already in the cache (`useTaskFamily` in `widgets/task-detail/model`; docs/limits.md, "Task lists").

Translations follow a typed i18next design:

- Each slice that shows text has `i18n/ja.ts`, `i18n/en.ts`, one `i18n/locales/<locale>.ts` per hand-translated locale and an `index.ts` that declares its namespace with `defineNamespace` (e.g. `entities/task/i18n` → `taskNs`). There is no central catalog; `shared/i18n/common` holds the words every slice uses.
- Japanese and English load with the slice. The other languages load one file at a time: `defineNamespace`'s third argument is `import.meta.glob("./locales/*.ts")`, and only the chosen language's file is imported (each is its own chunk). A slice of a page loaded later joins the running i18next when it is declared.
- Japanese is the source of truth (`as const`). English is checked with `satisfies TranslationOf<typeof taskJa>`, so a missing or extra key fails the type check. The other 15 hand-translated locales translate what they can and fall back to English for the rest; `pseudo` is made from English when chosen (`shared/i18n/pseudo.ts`), so it is never written by hand, and the language pickers do not offer it (`selectableLocales`; a saved `pseudo` still works). `test/i18n-resources.test.ts` checks every locale's keys and `{{variables}}` against Japanese, that a translated phrase is not the English copied, and that Latin-script labels keep English's capital letter.
- An error the API answers with shows a message, not its code: `common`'s `apiErrors` has one for each code a person can meet (limits, names taken, conflicts, read-only, import ownership…), in every locale (the test fails otherwise, and when a code is one the server does not send). `notify.error` keeps an `ApiError`'s code and the toast shows that message; `useErrorText()` does the same for a message shown in place. A slice may still map a code to wording of its own first (e.g. `manageCategories`' `errors.*`).
- Components call `useAppTranslation(taskNs)`; only `shared/i18n` talks to i18next. Keys are typed dotted paths (`t("field.title")`), and a text with `{{variables}}` requires them (`t("count", { count })`). Use another namespace's words with a second hook (`const { t: commonT } = useAppTranslation(commonNs)`).
- Plurals use i18next suffixes on top of the Japanese key, and each language has its own: its `Intl.PluralRules` categories, listed in `pluralCategories` (`shared/i18n/locales.ts`; the test checks the list against `Intl`). English writes `count_one` and keeps `count` for the rest; Polish writes `count_one`, `count_few`, `count_many` and `count`; Arabic also `count_zero` and `count_two`; Japanese, Chinese, Korean, Thai and Indonesian only `count`. `other` is the key itself (or `key_other`). A suffix the language does not have fails the type check and the test. A plural form may leave `{{count}}` out (a word for "one"), never another variable.
- The language is detected from the saved choice or the browser, saved in `localStorage` (`projectflare.locale`), and sets `<html lang dir>` for RTL languages.

Translating a language (one of `ar`, `de`, `es-419`, `es-ES`, `eu`, `fa`, `fr`, `id`, `ko`, `nb`, `pl`, `pt-BR`, `th`, `zh-CN`, `zh-TW`):

- Edit only that language's files: `apps/web/src/**/i18n/locales/<locale>.ts`, the locale lowercased (`fr.ts`, `es-419.ts`, `es-es.ts`, `pt-br.ts`, `zh-cn.ts`, `zh-tw.ts`). Every slice has one for every locale (empty `{}` when nothing is translated yet). Each default-exports the slice's keys in the same nesting as `ja.ts`, checked with `satisfies LocaleTranslation<typeof sliceJa, "fr">`; a slice made later gets its files the same way (copy another locale's file, empty its object and change the locale).
- Translate from `ja.ts`, with `en.ts` for the English wording and its plural forms. Keep every `{{variable}}`, and add the language's plural forms for each key English gives one (`count_one` in `en.ts`).
- When every key is translated, add the locale to `completeLocales` in `apps/web/src/shared/i18n/locales.ts`: `test/i18n-resources.test.ts` then fails, listing them, if a key is missing (including a plural form the language has), now or when a key is added later (so a new text needs that language's translation in the same change). To see what is left before that, add it and read the failure.
- Run `pnpm i18n:validate` for an actionable report over every selectable language, `pnpm i18n:validate --json` for automation, and `pnpm i18n:validate --strict` to fail on review warnings too. The normal `pnpm check` gate includes the strict audit. See [Translation validation](./development.md#translation-validation) for scope and reasoned exceptions. Keep `pnpm vitest run test/i18n-resources.test.ts`, `pnpm typecheck` and `pnpm lint` as the runtime/resource and type checks (`pnpm format` fixes formatting).

`pnpm i18n:usage` resolves references through the existing typed adapter using the TypeScript compiler. Direct translation-engine imports outside the adapter are rejected; unknown dynamic uses require review. Strict mode is part of the normal local gate. The legacy unreferenced keys have been removed and the allowance list is empty. See [Translation usage analysis](./i18n-usage-analysis.md).

A new language: add it to `supportedLocales`, `localeNames`, `localeDirections` and `pluralCategories` in `shared/i18n/locales.ts` (and to `latinScript` in the test when written in Latin script), then add its `locales/<locale>.ts` to the slices.

Tailwind CSS v4 is an implementation detail of `@projectflare/ui`. The theme tokens live in `packages/ui/src/styles.css`, which the app imports as `@projectflare/ui/styles.css`.

- `apps/web` never writes `className`, `style` or Tailwind classes. It composes `@projectflare/ui` components and passes meaning-based props only (`variant`, `size`, `tone`, `gap`, `layout`, ...).
- UI components accept no `className` or arbitrary values. When a screen needs a new look, add a prop or a component to `packages/ui` instead of styling in the app.
- `test/ui-boundary.test.ts` fails if styling leaks into `apps/web/src`.
- E2E tests select by role and accessible name (`row`, `region`, `article`), not by CSS classes.

Components are colocated in the slice that uses them, file names are kebab-case (enforced by oxlint), and imports use the `@/` alias for `apps/web/src` and the `@projectflare/ui` / `@projectflare/admin` workspace packages.

Screen state lives in the URL so pages can be reloaded, shared and navigated with back/forward:

- The page, project and task are in the path (`apps/web/src/shared/routing/routes.ts`): `/projects/:slug` (overview), `/projects/:slug/{tasks,board,gantt,wiki,integrations,plugins,members}`, `/projects/:slug/tasks/:taskId` (task detail), `/projects/new`, `/settings` and `/account`. A project's slug is unique in its organization; the app and the API work with its id, and routing translates between the two once the projects have loaded (`registerProjectSlugs`). A link with the id still works and is replaced by the slug. `/` opens the project opened last, or the first one. The Worker serves `index.html` for these paths (`not_found_handling = "single-page-application"`).
- Per-page state (task filter, search, page number, Gantt scale, integrations tab, selected wiki page, the task open in the board's drawer) is in the query string through [nuqs](https://nuqs.dev). Moving to another page drops it.

Comments and notifications load in pages from newest to oldest. The client asks for one more item than it shows to know whether "Load more" is needed, and continues with `?before=<created_at>&beforeId=<id>` (a keyset cursor, so new items do not shift the pages).

API responses are camelCase at the HTTP boundary. The admin client adapts them back into the current UI model (`snakeCaseKeys` in `packages/admin/src/api.ts`, plain loops and a bounded cache like the server's: about 7 ms instead of 45 ms for 10,000 tasks) while the presenters give the snake_case JSON clients have always read (see Backend Slices). Its requests are typed camelCase bodies (`TaskBody` and the others in `packages/admin/src/types.ts`). `json()` (`presentation/http/responses.ts`) renames keys with plain loops and a bounded cache of converted names, and sends compact JSON without indentation (`rawJson()` for backups and MCP's own responses are unchanged).

The editor UI uses Lexical for rich editing, Markdown shortcuts, history, links, lists, quotes, headings, and code blocks. Persistence stays Markdown-first so stored records and webhook/API payloads remain portable text.
Attachment cards dispatch Markdown snippets to the target Lexical editor through `INSERT_MARKDOWN_SNIPPET_COMMAND`, keeping uploaded media insertion as Markdown text rather than a storage-specific editor node.
Comment and wiki editors also listen for pasted or dropped image/video files, upload them through the same attachment API, refresh the attachment list, and dispatch the returned Markdown snippets into the current editor.

## Members And Permissions

```txt
packages/core/src/domain/access.ts                       # roles and the rules between them (pure)
packages/core/src/domain/access-policy.ts                # every API operation and what it requires (pure)
packages/core/src/application/usecases/access-policy.ts  # RequestAccess (the actor) and accessPolicy
packages/core/src/ports/members.ts                       # MemberRepository and InvitationMailer ports
packages/core/src/application/usecases/manage-members.ts # members, project members, invitations, sign-in admission
packages/core/src/application/usecases/sign-in.ts        # what signing in may write (restore, read-only, invitations)
packages/core/src/application/usecases/provision-instance.ts # managed mode: the one owner, and linking identities
packages/core/src/ports/provisioning.ts                   # the provisioning record and identity link ports
packages/cloudflare/src/infrastructure/database/repositories/member-repository.ts  # SQL adapter (D1 and PostgreSQL)
packages/cloudflare/src/infrastructure/cloudflare/mail/invitation-mailer.ts # Email Service adapter
packages/core/src/ports/users.ts                          # UserRepository: sign-in records, own profile
packages/core/src/application/usecases/manage-profile.ts  # renaming yourself
packages/cloudflare/src/infrastructure/database/repositories/user-repository.ts    # SQL adapter (D1 and PostgreSQL)
packages/cloudflare/src/presentation/http/access-control.ts # every /api route and the operation it is
packages/cloudflare/src/presentation/http/api-route.ts      # the handler types
packages/cloudflare/src/presentation/http/member-routes.ts  # HTTP for members and invitations
packages/core/src/application/usecases/manage-api-tokens.ts # API tokens, and authenticating a token's caller
packages/cloudflare/src/presentation/http/token-auth.ts     # the one token authenticator, for /api/cli/ and /mcp
```

- Who may do what is core's access policy: `accessRequirements` (`domain/access-policy.ts`) names every operation and what it requires (any signed-in user, a member or admin of the organization, the installation's admins, a project role, or a role in the project a task, wiki page or attachment belongs to), and `accessPolicy` applies it to a request's `RequestAccess`. The token rules are there too: a read-only token changes nothing, a token never administers an organization or the installation, never leaves an organization or makes one, and reaches only its organization and, when it names some, its projects.
- Every `/api` route is one key, `"METHOD /path/:param"`, in the route table (`access-control.ts`), with the operation it is; the operation applies to the route's first parameter. Handlers are maps under the same keys, one `*-routes.ts` file per area (`projectRoutes`, `taskRoutes`, `wikiRoutes`, `attachmentRoutes`, `integrationRoutes`, `memberRoutes`, `tokenRoutes`, ...), merged into `apiHandlers` in `worker.ts`, and the compiler checks that every route has a handler. Handlers get their parameters by name, decoded.
- The router signs the user in, then matches the route and checks its operation before any handler runs (MCP tools check the operation of their REST route the same way, `authorizeOperation`). Routes are deny-by-default: a route without an operation answers 404. The health check and the GitHub and generic webhooks are answered before sign-in: they check a signature or token of their own.
- Who can open a project is one rule, `effectiveProjectRole` (`domain/access.ts`): organization owners and admins are admins of every project; anyone else needs a project role and to be a member of the organization. The repositories return roles as facts (`findProjectAccess`, `listProjectAccess` for many projects in one query, `listUserProjectRoles`, `listProjectMemberships`); the project member list, the projects one sees, the projects a token may name and who may be assigned a task (by hand, by a recurrence or by an automation rule) all follow it.
- Use cases that show only what the actor may see take the actor (`RequestAccess`): the projects listed (their roles read together with `projectRoles`, so the project list, my tasks, the roadmap and the sidebar's figures cost the same number of queries however many projects there are), an organization's tasks and figures, the inbox, a task by key, GitHub repositories linked to projects, automation rules (masked for non-admins), saved views (`isViewVisibleTo`: one's own and the shared ones; editors change the shared ones) and API tokens (never managed with a token).
- A project is invisible (404) to people outside it; a role that is too low gets 403.
- A user's name is set from Cloudflare Access when they first sign in; after that it is theirs to change on `/account` (`PATCH /api/me`), and later sign-ins keep it.
- Read-only (docs/limits.md) is decided in core: `domain/instance.ts` says which operations a read-only instance takes (`instanceAllows`; reads, switching the state back, starting an export) and `runInstanceCommand` refuses the rest before they run. The router only names a route's operation (GET and HEAD read; the exceptions by route); webhooks, the queue, the cron, audit entries, MCP's write tools and backups ask the same use cases, and both sign-in paths go through `sign-in.ts`.
- Finer rules (only owners touch owners, keep one owner, only organization admins invite people into the organization) live in the use cases, so they hold for any caller.
- Project and workspace responses carry `my_role`, which the web app uses (`usePermissions` in `entities/project`) to hide what the server would refuse.

## Task Keys

```txt
packages/core/src/domain/project.ts          # isProjectKey, suggestProjectKey, taskKeyOf, parseTaskKey (pure)
migrations/0010_task_keys.sql                # projects.key, projects.last_task_number, tasks.number (+ backfill)
```

- Each project has a `key` (2–6 uppercase letters or digits, starting with a letter; unique in the organization).
  New projects get one from their slug (`website-redesign` → `WR`, `mobile` → `MOB`, numbered when taken: `WR2`);
  project admins change it with `PATCH /api/projects/:id { key }` (400 `invalid_project_key`, 409
  `project_key_taken`). Existing projects got the first four letters of their slug in the migration.
- Each task has a `number` in its project, from 1 in creation order. Creating a task bumps
  `projects.last_task_number` and inserts the task with that value in one batch (a D1 batch; a Postgres transaction,
  where the UPDATE's row lock serializes concurrent creations); `UNIQUE (project_id, number)` backs it up.
- Every task read returns `number` and `task_key` (`PF-142`), computed from the project's current key, so renaming
  the key renames its tasks' keys. `GET /api/workspaces/:id/tasks/:key` finds a task by key (404 unless the caller
  can see its project). Task URLs in the web app carry the key; a key the app has not learned from a task list yet
  (a task made after the list was loaded) is looked up there, in the project's organization.

### Task references

```txt
packages/core/src/domain/task-reference.ts               # findTaskReferences, typedTaskReference, parseTaskKeyList
packages/core/src/application/usecases/manage-tasks.ts   # findTasksByKeysUseCase
packages/ui/src/markdown-view/text-references.ts         # the remark plugin (hand-written mdast traversal)
packages/ui/src/markdown-view/reference-link.tsx         # ReferenceLink
packages/ui/src/markdown-editor/editor-suggestions.tsx   # SuggestionPlugin: lists offered while writing
apps/web/src/entities/task/ui/task-markdown.tsx          # TaskMarkdown, api/referenced-task-queries.ts
apps/web/src/entities/task/ui/use-task-suggestions.ts    # useTaskSuggestions, model/task-suggestions.ts
apps/web/src/entities/member/ui/use-mention-suggestions.tsx # useMentionSuggestions
```

- Markdown of a project (task descriptions, comments, wiki pages and the wiki editor's preview) names tasks as GitHub
  names issues: `#12` is task 12 of the text's project, `PF-12` the task with that key in the organization. Where a
  reference may stand is one rule, `findTaskReferences`: not after a Latin letter, a digit, `_` or one of
  `& # / . @ -` (so `abc#12`, `x/#12`, `&#12;` are none; `タスク#12` and `(#12)` are), not running on into a Latin
  letter, a digit or `_`, nor into `-` or `.` followed by one (`#12abc`, `PF-1-2`, `#1.5`); numbers from 1 with at
  most 9 digits, keys uppercase as projects' keys are.
- `MarkdownView` takes `references` (`find`, `render`) and reports what it found (`onReferences`); it knows nothing
  of tasks. Its remark plugin runs after remark-gfm, only on plain text: code, inline code, links and their text
  (autolinked URLs too), definitions, images and raw HTML are left alone. Each reference becomes a link node marked
  `data-reference` whose text is the reference as written (a heading's id is made from that text), and the app's
  `render` gives what it shows: a `ReferenceLink` to the task's page, named by its key, with its title and status as
  the hover title and struck through when done; null (unknown, or not visible) leaves the text as written.
- `TaskMarkdown` resolves `#12` from the project's task list when it is in the cache (no request). The others, and
  the project's own when its list is not read, are one request per document,
  `GET /api/workspaces/:id/tasks/by-key?keys=PF-1,WEB-2` (at most 50 keys, only keys of projects the reader can see),
  cached under `referencedTasksKey` (`shared/api/query-keys.ts`, below the cross-project `workspaceTasksKey`, so a
  task change takes the saved task in and marks it stale). The route answers `{ tasks: [{ id, projectId, taskKey,
  title, status, statusName, statusIsDone }] }` with only the tasks of projects the caller can open, as reading a
  task (a key that names no task and one they cannot see are both left out); `400 invalid_task_keys` (`field:
  "keys"`) for anything that is not a list of task keys or more than 50 of them. It is not in `/api/cli` or MCP.
- The editor keeps references as typed (`test/markdown-lossless.test.ts`); only the rendered view links them.
- Suggestions while writing: the Markdown editor takes `suggestions` (`EditorSuggestionSource`: `match` the text
  before the caret, hear the query, give `items` with the text each writes), drawn by Lexical's
  `LexicalTypeaheadMenuPlugin` with a menu of packages/ui (a listbox the editor points at with
  `aria-activedescendant`); it knows nothing of tasks or people. ↑ ↓ move, Enter, Tab or a click choose, Escape
  closes and leaves the text (and goes no further, so it does not also close a comment being edited), ⌘ Enter is left
  to the form; nothing is offered in code. While an input method composes the list neither opens nor closes, and the
  Enter (or Tab) that commits the composition, sent while composing or just after (`isComposing`, key code 229),
  chooses nothing. The chosen text replaces the query found again at the caret, so an Enter typed before the menu
  caught up with the last key still replaces the whole query.
- Tasks (`useTaskSuggestions`, in the task description, comments new and edited, and wiki pages): where a reference
  is being written is core's `typedTaskReference`, built on the same pattern as `findTaskReferences` (`#`, `#12`,
  `#login`, `WEB-`, `WEB-12`, `WEB-ログイン`; not `abc#`, `x/#`; a key of no project the reader can see offers
  nothing). Digits are the start of a number (lowest first), other text part of the title in any case or script
  (titles starting with it first), nothing the newest; at most 8, each with its key, title and status. The text's own
  project's tasks come from its task list in the cache, with no request; another project's (after `WEB-`), and the
  own project's when its list is not read (a wiki page), from the tasks the reader can see across projects
  (`GET /api/workspaces/:id/tasks?assignee=any&status=all&limit=1000`, the command palette's read, under
  `workspaceTasksKey`, so the two share it), asked for once the query has stood for 200 ms and not at all if it is
  left first; further typing filters it. There is no text search route for the browser (MCP's `search_tasks` is
  per project and by title or description, not by number), so none was added; an organization with more than 1000
  tasks gets suggestions from the first 1000 of that read. Choosing writes `#12` for the own project's task and
  `WEB-12` for another's, then a space.

## Inbox And Mentions

```txt
packages/core/src/domain/inbox.ts                          # findMentions, mentionText, typedMention, commentRecipients
packages/core/src/application/usecases/manage-inbox.ts     # notify on assignment and comments; list, mark read
packages/core/src/ports/inbox.ts                           # InboxRepository
packages/cloudflare/src/infrastructure/database/repositories/inbox-repository.ts
packages/cloudflare/src/presentation/http/inbox-routes.ts  # HTTP (also the task-by-key route)
apps/web/src/entities/inbox, widgets/mentions-panel, pages/inbox
```

- Read state is a person's, so it lives here only. A project's notifications (`notifications`) are the project's
  activity, the same for everyone, with no read state (their old `read_at` column is no longer used).
- A person's notifications (`inbox_notifications`, migration 0011) are separate from a project's notifications:
  `assigned` (someone else assigned them a task, on creation or later), `commented` (someone else commented on a task
  assigned to them) and `mentioned` (someone else mentioned them in a comment). Never one's own actions, only people
  who can see the project, and one notification per person per comment (a mentioned assignee gets the mention).
- Mentions: `@` followed by a person's name as shown in the app (`@佐藤 美咲`, `@Mia Chen`) or their email before the
  `@` (`@mia`), case ignored. The `@` must not follow a Latin letter, digit or `_.+-` (so `a@b.com` is no mention),
  and the name must not run on into a Latin letter, digit or `_`; the longest matching name wins. Only people who
  can see the task's project can be mentioned.
- Writing a new comment, `@` offers those people (`useMentionSuggestions`: the project's members list, which is the
  same audience, less the writer), matched on name or email before the `@`; choosing writes `mentionText` (`@` and
  the name, or the email's local part for someone without one) and a space, which `findMentions` reads as that
  person. Where a mention is being written is core's `typedMention`, on the same rule for what may precede the `@`.
  Only a new comment notifies, so only the new-comment box offers people: not an edited comment, a task description
  or a wiki page.
- The task flows (`createTaskFlowUseCase`, `updateTaskFlowUseCase`, `createTaskCommentFlowUseCase`) notify after
  the change is saved, for the REST API and MCP alike; a failed notification is logged, not reported as a failed
  change.
- API (only the caller's own notifications; listing leaves out projects the caller can no longer see):
  `GET /api/workspaces/:id/inbox?limit=&before=&beforeId=&unread=1` → `{ items, unreadCount, hasMore }`,
  `GET /api/workspaces/:id/inbox/unread-count` → `{ count }`, `POST /api/workspaces/:id/inbox/read-all`,
  `PATCH /api/inbox/:id { read?: boolean }`. Read-only API tokens cannot change read state.

## Comment Reactions

```text
packages/core/src/domain/task-collaboration.ts                       # commentReactions, quickReactionEmoji, parseCommentReaction, summarizeCommentReactions
packages/core/src/application/usecases/manage-task-collaboration.ts  # reactToTaskCommentUseCase
migrations/0048_task_comment_reactions.sql                           # (comment_id, user_id, content); PostgreSQL 0040
```

- Eight quick reactions, as GitHub's, stored by name: `+1` 👍, `-1` 👎, `laugh` 😄, `hooray` 🎉, `confused` 😕,
  `heart` ❤️, `rocket` 🚀, `eyes` 👀. Any other single emoji may be given too (Unicode's RGI emoji: a skin tone, a flag
  and a joined sequence are one), stored as itself; a quick one's emoji is stored by its name (👍 and `+1` are one), a
  text-style emoji in its emoji form (❤ as ❤️). Core checks it (`parseCommentReaction`, `invalid_reaction`); the
  table keeps only who reacted to which comment with what, removed with the comment or the account.
- `PUT /api/tasks/:taskId/comments/:commentId/reactions/:content` gives the caller's reaction and
  `DELETE` (same path) takes it back; both answer the comment with its reactions. Giving one twice or taking back one
  never given changes nothing. The rule is the comments' (`task.edit`): whoever may comment may react, so a viewer
  may not. Reactions notify no one and are not recorded in the task's history.
- Comments are read with `reactions: [{ content, count, users: [{ id, name }] }]` (REST, MCP and the timeline): the
  quick ones first in their order, then the others in the order they were first given; who reacted in the order they
  did. Backups keep them; a project export and GitHub sync do not.
- The web picker shows the quick set and searches every other emoji by its English and Japanese names and tags
  (`features/react-to-comment/model/emoji-search.ts`, kana and width folded). The names come from `emojibase-data`
  (MIT), loaded on the first search only (about 175 KB compressed, in chunks of their own); only emoji that
  `parseCommentReaction` takes are offered.

## Custom Emoji (Stamps)

```text
packages/core/src/domain/custom-emoji.ts                        # names, images, the custom:<id> reaction
packages/core/src/application/usecases/manage-custom-emojis.ts  # list, add, delete, image
packages/cloudflare/src/presentation/http/custom-emoji-routes.ts
migrations/0049_custom_emojis.sql                               # PostgreSQL 0041
```

- An organization's own emoji: a name unique in it (1 to 32 of `a-z`, `0-9`, `_`, `-`, starting with a letter or a
  digit; typed with or without colons, in any case) and an image of at most 256 KB, a PNG, GIF, WebP or JPEG by its
  content (never SVG). An organization has up to 500. The image is kept in the file bucket (`FILES`) under
  `<workspaceId>/custom-emojis/<id>` and counts towards the instance's storage limit, as attachments do.
- `GET /api/workspaces/:workspaceId/custom-emojis` lists them by name (`id`, `name`, `reaction`, `imageUrl`,
  `contentType`, `byteSize`, `createdByUserId`, `createdByName`, `createdAt`); `POST` (multipart: `name`, `file`) adds
  one; `DELETE …/custom-emojis/:emojiId` deletes one; `GET …/custom-emojis/:emojiId/image` serves its image. Any
  member may list, add and see them; only the uploader or an admin may delete one (`custom_emoji_not_yours`).
- One is given as a reaction by `reaction`, `custom:<id>`, on the reactions' routes: only one of the comment's
  organization (`invalid_reaction` otherwise). The comment's `reactions` carry that content; a client shows the image
  of the emoji with that id from the list. Deleting an emoji takes the reactions it was given with it.
- Backups keep the table, and the images with the bucket's other files.
- The web app manages them in the organization's settings, tab "Stamps" (`features/manage-custom-emojis`): a name
  (the file's when none is typed) and an image; the delete button shows for one's own and, for admins, for all. The
  reaction picker offers them after the quick set and first among what a search finds by name (`:ship` finds
  `:ship-it:`); a reaction with one that is not in the list (deleted meanwhile) is not shown.
- In text (a task's description, comments, wiki pages), `:ship-it:` stands for the emoji of that name: it is stored
  as written, and the web shows the organization's emoji as its image (`TaskMarkdown`, with the task references); a
  name of no emoji, or of one deleted meanwhile, stays as written. Where a name may stand is core's rule
  (`findEmojiShortcodes`: not right after or before a Latin letter, a digit or `_`, so `10:30:45` is none; never in
  code, links or URLs). While writing, `:` and a letter offer the organization's emoji whose names hold what is typed,
  then other emoji found by name (`useEmojiSuggestions`; `typedEmojiShortcode`); another emoji is written as itself.

## AI Activity

Sessions of AI tools and summaries of their work, reported by people's own clients and kept apart from tasks, task
history, notifications and the audit log (#91). Core's `domain/ai-activity.ts` parses a report and decides what it
changes (a newer sequence only; `ended` against older reports; one activity per client id); the repository writes a
report's session and activity together, guarded so that concurrent reports decide again. See
[ai-activity.md](ai-activity.md).

## Refactoring Rule

When adding or changing behavior:

- Put pure business rules in `packages/core/src/domain/`.
- Put orchestration in `packages/core/src/application/usecases/`.
- Define required IO as `packages/core/src/ports/`.
- Implement Cloudflare-specific IO in `packages/cloudflare/src/infrastructure/`.
- Pick adapters only in the composition root (`packages/cloudflare/src/infrastructure/adapters.ts`); `packages/cloudflare/src/index.ts` only exports the Worker.
- Add a route as a key in `access-control.ts` and a handler in its area's `*-routes.ts`, never in `worker.ts`.
- Keep HTTP handlers responsible only for request parsing, response formatting, and adapter wiring.

## Next Extraction Targets

- Optional: move remaining GitHub event lookup and webhook signature receipt details behind smaller ports

## Automation Runs

Each rule and trigger has one row in `automation_runs`, taken under a 20-minute lease. That is longer than a queue consumer can run.

- When a rule's conditions match, its actions as they stand then are saved with the run. Each action that finishes is recorded in `automation_action_runs`.
- A retry runs only the saved actions that have not finished, and does not evaluate the conditions again. A retry happens for a failed run (redelivered by the queue), or for a running run whose lease ran out because its worker stopped (sent again by the cron, at most 50 per pass).
- Only the attempt that holds the run records its result. An attempt that was taken over cannot overwrite the result of the attempt that replaced it.
- Rules are evaluated in the order they were made, each against the task as the rules before it left it. An action that runs after a task change in the same rule sees that change.
- Each new run counts its actions against the budgets of the change that started the chain (`automationBudget`, docs/limits.md); automation changes carry that change's operation as `root_operation_id` in their events (in the outbox and the run's message, not in `task_events`). A run that does not fit is recorded as `skipped`, and no more runs start for that chain.
- An `assign` action must name someone who can open the project (`effectiveProjectRole`, as assigning by hand): saving a rule that names anyone else is refused (`400 assignee_not_project_member`), and someone who left the organization after the rule was saved is not assigned when it runs (the run fails with `assignee_not_member`), even if their project role was left behind.
- Where the decisions live: limits on saving a rule, how a stalled run that can never go on ends (rule turned off: `skipped`; stopped 10 times or an unreadable message: `failed`), which tasks the overdue scan takes (`overdueTaskCriteria`) and which run may be retried are in core (`domain/automation.ts`, `usecases/manage-automations.ts`), against the ports in `ports/automation.ts`. The database adapter only reads and writes (the overdue query implements the criteria in SQL); `presentation/jobs/automation-runner.ts` only chooses the queue or inline delivery and its time budget.
- External steps are at least once. A webhook's `Idempotency-Key` is `runId:actionIndex`: the same on every retry, and different for each webhook of a rule. The body also carries `runId` and `actionIndex`. An in-app notification is made once, whatever the retries; its channel deliveries (Slack, webhooks) may repeat.

## Open Tasks

One definition, in core: `isOpenTask` (`packages/core/src/domain/task.ts`). A task is open when its status is neither
done nor archived. A task whose status is no longer defined (the project deleted the status) is open, as the board
shows it.

- Every place that lists or counts open tasks uses it: "my tasks" across projects (`status=open`, `TaskListFilter.openOnly`),
  the projects' open and overdue counts (`figuresByProject`), a member's open tasks per project (`open_task_count`),
  the overdue automation scan (`overdueTaskCriteria` / `isOverdueCandidate`), the period report's open tasks with a
  due date, and a recurrence's `skip_if_open`.
- Queries that filter or count in the database implement exactly this, on D1 and PostgreSQL alike:
  `openTaskCondition` (`infrastructure/database/open-task.ts`), with the status LEFT JOINed on (project, id):

  ```sql
  LEFT JOIN task_statuses s ON s.project_id = t.project_id AND s.id = t.status
  WHERE s.id IS NULL OR (s.is_done = 0 AND s.is_archived = 0)
  ```

- Behaviour change (one definition instead of three): tasks in an archived status no longer count as open in "my
  tasks", the projects' open and overdue counts or a member's open tasks, and no longer keep a recurrence with
  `skip_if_open` from making its next task. Tasks whose status was deleted now count in a member's open tasks and are
  taken by the overdue scan (they were left out of both before).
- The web app follows it too. A project's task classifier (`entities/task/model/task-filters.ts`: the "open",
  "overdue" and "due soon" filters, the due-date colours, the overview's member load and its overdue list, the board,
  list and Gantt) calls core's `isOpenTask` with the flags of the task's status in the project's statuses. Lists of tasks from several projects
  (`entities/task/model/open-task.ts`, `isOpenTask`) read the status flags joined onto each task (`status_is_done`,
  `status_is_archived`, both null when the status was deleted) and call core's `isOpenTask` (the API's 0/1 flags
  given to core as booleans by `statusFlagsOf`): "my tasks" by due date
  (an archived task is in the "done" group, never overdue), the week's open tasks, the order by project, and the
  roadmap (a project's work left, "late", "at risk", its alert and its tasks' overdue flag). A roadmap project is
  "done" when it has a done task and no open one. "Overdue" is core's `isOverdue` in both (an open task due on a
  calendar day before the person's own today, compared as YYYY-MM-DD), the scan included; "due soon" counts calendar
  days (`entities/task/model/calendar-day.ts`), so a daylight-saving change cannot drop the fourth day ahead.
  Done counts and progress (done tasks out of all) still count done
  tasks only; the roadmap shows a project's archived tasks beside its progress ("50% · 1 archived"), so that a
  finished project below 100% reads as such.
- The "Review" filter of the task list shows the tasks whose status has the project's review flag (`is_review`, set
  in the status settings; core's `isReviewStatus` in `domain/task-status.ts`), never a status guessed from its id or
  name. A new project's "Review" status has it. Migrations `0047_task_status_review.sql` (D1) and
  `migrations-postgres/0039_task_status_review.sql` gave it to every existing status the old guess matched (id
  `review`, or a name containing "review" in any case), so the filter shows the same tasks after the upgrade; a
  backup of an older release is restored the same way (`withNewerColumns` in `domain/backup.ts`). A renamed or
  translated review status stays in the filter; a status merely named, say, "Review notes" is not in it unless the
  project flags it. GitHub's pull-request sync moves a task to the first status with the flag too.
- Behaviour change in the web app: tasks in an archived status no longer count as overdue, at risk or open in "my
  tasks" (by due date or by project) or on the roadmap, and a project whose remaining tasks are all archived is no
  longer "late".

## Creating Tasks

Every path makes a task with `createTaskWithHistoryUseCase`, through `createTaskFlowUseCase` (the `createTask` action): the REST API, MCP, a generic webhook and a GitHub issue. The task is always in one of the project's statuses; with none given, it gets the first. It has one `created` event, and afterwards it runs `task.created` automations and the `task:created` plugin hook and sends one "Task created" notification. Webhooks pass `createTask` to their adapters, as GitHub already did with `updateTask`. Their changes carry `source: "webhook"`, `actorType: "system"` and the webhook event's id as the operation. Only the task repository numbers and inserts tasks (`numberedTaskInsert`).

Before this, a generic webhook made its tasks in the status `todo` whether or not the project had one. To find tasks whose status is not one of their project's:

```sql
SELECT t.id, t.project_id, t.status
FROM tasks t
LEFT JOIN task_statuses s ON s.project_id = t.project_id AND s.id = t.status
WHERE s.id IS NULL;
```

## Webhook Events

Every webhook event is kept in `webhook_events`, once per sender's id (`external_id`) within its source and `scope`: GitHub's `X-GitHub-Delivery` (scope `""`), or a generic endpoint's `Idempotency-Key` header (scope: the endpoint). An event without one is always new, as before (NULLs are distinct in the unique index, in D1 and PostgreSQL alike). Its `status` is `queued`, then `processing` while a GitHub consumer handles it, then `processed`, `skipped` (with the reason in `error`: `no_project_match`, `older_than_applied`, `untrusted_pull_request_author` (a pull request by an author outside the repository: see GitHub webhook processing), or `repository_relinked` when a retry finds the repository linked to another project than the event's) or `failed` (with the error). Finished events are deleted after 30 days by the cron, failed or still queued ones after 7; a generic endpoint keeps at most 1,000 events and only the first 2,000 characters of each body, and its events are deleted with it (`docs/limits.md`).

- **GitHub**: a delivery already finished answers 202 with `duplicate: true` and does nothing; one still queued or failed is queued again, so GitHub's "Redeliver" stays a way to recover. The queue message carries the event's id, not its payload (a message holds at most 128 KB): the consumer reads `payload_json`. Such a redelivery can put a second message for the same event on the queue, so the consumer takes the event first, in one conditional `UPDATE` (to `processing`, from `queued`, `failed` or the older `received`): only the consumer that changed the row handles it. Another one is retried later without being recorded as a failure, and then finds the event finished. A redelivery does not reset an event in `processing`. While it is `processing`, `processed_at` holds when it was taken; after 5 minutes (a consumer that died) another consumer may take it, and the queue's retries of a message that found it taken (30 s, doubling, at most 300 s, 5 times) outlast that. One task per issue is also kept by the issue's link (`github_issue_links`), whichever events arrive. A failed event can also be sent again with `POST /api/projects/:projectId/webhook-events/:eventId/retry` (project admin); `GET /api/projects/:projectId/webhook-events?status=failed` lists them.
- **Generic**: a request sent again with the same key answers with which task the first one made (`id`, `taskKey`, `createdAt`; `duplicate: true`), never the task as it is now; while the first is still being made, 409 `webhook_event_in_progress`. An attempt that failed or stopped after its task was written is matched to that task by the event's operation (the task's `created` history event), so it is not made twice. The event keeps the endpoint and the task it made.
- **Comments**: a GitHub comment keeps its id (`task_comments.external_id`, `github:<id>`). `created` makes it once, `edited` changes it and `deleted` removes it. Comments synced before this have no id and are left as they are.
- **One task per issue**: `github_issue_links` holds the task of an issue in a project. Making the task first claims the row; another worker that finds it claimed fails with `github_issue_sync_in_progress` and is retried, then finds the task. A claim without a task is taken again after 5 minutes. A task linked before this becomes the link on its next event. (A table of its own, since `tasks` may already hold two tasks for one issue: those stay, and the oldest is the one kept in sync.)
- **Order**: the link keeps the last applied `issue.updated_at`, and `pull_request.updated_at` apart from it. An older event is skipped. A repeat of an applied event changes nothing and notifies no one.

The columns follow `connector_event_receipts` and `connector_links` in the implementation plan (phase 6), to move there with the Connector SDK.

## Task Outbox

The work that follows a saved task change (automations, the new assignee's inbox, the `task:created` plugin hook and the "Task created" notification) is written as a row of `outbox_messages` in the same batch as the change and its history. So a change that was not saved leaves no row, and a saved change's work is not lost when sending it fails. The row is named after the change's first event (`obx_<event id>`) and holds its events; `task_events` itself keeps no delivery state.

- After the batch, the row is sent to the queue as `{ type: "outbox.dispatch", id }` (only the id: a queue message holds at most 128 KB) and `dispatched_at` is set. A bulk change and a CSV import send their rows together (`TaskFollowUps.requestAll`: one `sendBatch` per 100 rows, marked sent with one update; when the batch fails every row of it is kept for the cron). Without a queue, its work is done at once (one row after another). Either way a failure is logged and the API answers with the saved change; the row gets `attempts`, `last_error` and a later `available_at` (1 minute, doubling, at most a day).
- How a row is sent, done, given back and sent again is decided in core (`usecases/deliver-outbox.ts`, through the `OutboxRepository` and `OutboxDispatch` ports of `ports/outbox.ts`), and its timing too (`domain/outbox.ts`: the lease, the backoff, how long a done row is kept); the SQL adapter only stores. A row of a type this version does no work for is marked done; one whose payload cannot be read is given back and tried again.
- The hourly cron sends again the rows that are due and not sent, up to 100 a run, and deletes rows done more than 7 days ago. The cron's interval is unchanged, so `wrangler.toml` is too: a queue that fails to accept a message is rare, and its work waits at most an hour.
- Delivery is at least once. The consumer takes the row with a lease and sets `processed_at` when its work is done, so a second message for it (sent again before its sending was recorded) does nothing. Within the work, the notifications carry ids from the row and automations are kept once per trigger by their runs (see Automation Runs). Only a plugin hook can run again, when an automation after it failed and the row is tried again.
- Whether any rule is on is decided when the row is handled, not when the change is written.
- A GitHub delivery that the queue does not accept is answered 202; its event is kept as `failed` with `queue_send_failed`, and the cron sends it again.
- Notification channels get 10 seconds to answer; an answer that is not 2xx is logged.

**An `Idempotency-Key` for creating tasks (REST, MCP) is not added.** The outbox stops a failed send from answering 500, which was what made people send again. Tasks are mostly made from the app, where a lost answer is rare and the new task is visible. Generic webhooks, whose senders retry on their own, take the header already (see Webhook Events). If API clients need it, it can be added in the same way, kept per token.

## Input Checks

- **Bodies**: every route reads its JSON body with `readJsonObject` (`presentation/http/request-body.ts`). Broken JSON, or a body that is not an object (`null`, an array, a number), is `400 invalid_json`. The few routes whose body may be left out use `readOptionalJsonObject`, which reads a missing or broken body as no fields.
- **Values**: values are checked in `core`, by the use case, so the REST API, MCP and webhooks give the same error code.
  - Tasks use `checkTaskValues` in `domain/task-input.ts`:
    - text must be Text (below), at most 500 characters for a title and 100,000 for a description
    - priority must be one of the four
    - progress must be a number from 0 to 100
    - a date must be a `YYYY-MM-DD` that exists; a date with a time is stored as its date
    - the start date may not be after the due date (`due_before_start`): on create, and on an update that moves either date, against the other date as the task has it
    - `externalUrl`, `githubIssueUrl` and `backlogIssueUrl` must be http or https URLs (`invalid_url`)
    - tags must be a string or a list of strings
  - Comments, wiki pages and projects use `checkTextFields` and `checkDate` in `domain/input-checks.ts`, which delegate to the value objects below.
  - The other entry points build their values in the domain the same way, so REST, MCP, automations, webhooks and the app's own writes share one rule each:
    - automation rules: `validateAutomationRule` (`domain/automation.ts`) rebuilds a rule from its known keys only, each part a value object (bounded text, condition values, `checkOutboundUrl`'s URL, real booleans)
    - notifications: `parseNotificationContent` (`domain/notification.ts`) in `notifyProjectUseCase`; channels `parseNotificationChannelInput` and `checkOutboundUrl`
    - webhook endpoints: `parseWebhookEndpointInput` (`domain/webhook.ts`)
    - GitHub: `parseGitHubRepositoryRef` (owner, name, derived URL), `parseGitHubDelivery` (headers of a signed delivery), comments through `parseCommentBody` (`domain/task-collaboration.ts`), the rule of every comment
    - plugins: `parsePluginId`, `parseApprovedCapabilities`, `parsePluginSettings` (against the descriptor's `settingsSchema`) in `domain/plugin.ts`
    - invitations `parseEmail`; a person's name (profile, provisioned owner) `parsePersonName` (`domain/access.ts`); the name a sign-in's identity gives `personNameFromIdentity` (cut to 80, never refused)
  - Routes read only the transport (the JSON body, headers) and pass the values on as they came; they do not drop or coerce a value of the wrong type, so the use case answers it with 400.
  - The errors are 400 with the field: `invalid_task_field`, `invalid_field`, `invalid_text`, `value_too_long`, `invalid_url`, `invalid_priority`, `invalid_progress`, `invalid_date`, `due_before_start`.
- **Value objects** (`core/src/domain/values/`, imported as `@projectflare/core/domain/values`): a request's value becomes one only through its parse function, which throws `400 { error, field }`. Each is a branded TypeScript type, so a port that takes one cannot be handed an unchecked string:

  | Value          | Parse function                                    | Rule                                                                                                                                                                                                                                       | Default code                                      |
  | -------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
  | `Text`         | `parseText(value, { field, max, maxBytes? })`     | a string, well formed (no lone surrogate), no NUL or other C0 control character but tab, LF, CR; at most `max` UTF-16 units and `maxBytes` UTF-8 bytes (never more than `maxTextBytes`, 1,500,000, inside D1's 2,000,000-byte value limit) | `invalid_field`, `invalid_text`, `value_too_long` |
  | `Name`         | `parseName(value, { field, max })`                | Text, trimmed, not empty, one line (no control characters at all)                                                                                                                                                                          | also `value_required`                             |
  | `HttpUrl`      | `parseHttpUrl(value, { field, max? })`            | trimmed, absolute `http:` or `https:` with a host, at most 2,000 characters by default                                                                                                                                                     | `invalid_url`                                     |
  | `Email`        | `parseEmail(value, { field })`                    | trimmed, lower case, at most 254 characters, `local@domain.tld`                                                                                                                                                                            | `invalid_email`                                   |
  | `CalendarDate` | `parseCalendarDate(value, { field, code? })`      | a day that exists as `YYYY-MM-DD` (2026-02-31 refused); a date and time gives its date                                                                                                                                                     | `invalid_date`                                    |
  | `DateRange`    | `parseDateRange(start, end, { field?, code? })`   | the start not after the end when both are there                                                                                                                                                                                            | `due_before_start` (field `dueOn`)                |
  | `Integer`      | `parseInteger(value, { field, min, max, code? })` | a JSON number, finite, whole, in range                                                                                                                                                                                                     | `invalid_field`                                   |
  | `Position`     | `parsePosition(value, { field })`                 | an Integer from 1 to `maxPosition` (100,000)                                                                                                                                                                                               | `invalid_field`                                   |
  | boolean        | `parseBoolean(value, { field })`                  | `true` or `false` only (not `"false"`, not 0)                                                                                                                                                                                              | `invalid_field`                                   |
  | enum           | `parseEnum(value, allowed, { field, code? })`     | exactly one of `allowed`                                                                                                                                                                                                                   | `invalid_field`                                   |
  | `Id`           | `parseId(value, { field })`                       | a string, trimmed, not empty, at most 200 characters                                                                                                                                                                                       | `invalid_field`, `value_required`                 |

  Text functions take `codes: { type, invalid, tooLong, required }` so a caller keeps the codes its clients already know (`milestone_name_too_long`, `invalid_task_field`). `parseOptional(value, parse)` tells a field left out (undefined) from one cleared (null or ""). A value read back from the database and kept unchanged by an update is passed on with `storedValue<T>(value)`, never a request's value. Ports that take value objects so far: `ProjectUpdatePatch` (name, dates, repository URL), `TaskStatusUpdatePatch`, milestone and category updates, `TaskReferences.categoryIdByName` / `milestoneIdByName` (a `Name`), a wiki page's `WikiSlug`, the organization rename, notification delivery (`ProjectNotificationInput`), GitHub repository lookups and links (`GitHubOwner`, `GitHubRepositoryName`, `HttpUrl`), synced GitHub comments (`Text`) and plugin installs (`PluginCapability[]`).

- **Decisions stay in the domain, storage in the repository.** Which existing category or milestone a typed name means (`findByName` in `domain/names.ts`: case aside, the exact spelling first) is decided by the use case from the project's ids and names; the repository only inserts-or-gets, keyed by `nameKey` (the mapper writes it to `name_key`, whose unique index makes two creations at once give one row: docs/database.md, "Identity and integrity"). A write that loses such a race comes back through the port as a result (`create` / `update` resolve to false, `createPage` to false, `updatePage` to `"slug_taken"`), and the use case answers it with the same code as its own check (`category_name_taken`, `milestone_name_taken`, `wiki_slug_taken`), or, for a slug made from a title, tries the next one. A wiki page's slug (`wikiSlugFrom`, `parseWikiSlug`, numbering in `manage-wiki.ts` from `WikiRepository.takenSlugs`) is chosen before the repository stores it as given. A task's category or milestone given by name is found or made only after every other check of the task has passed (`NamedTaskReferences` in `manage-tasks.ts`).
  - What a deletion does to other records is the use case's, through port methods named after their effect: deleting a template pauses its recurrences first (`RecurrenceRepository.pauseForTemplate` with `templateDeletedPauseReason`); deleting a milestone or a category takes its tasks (and a category's templates) out of it without history events (`deleteAndDetachTasks`, `deleteAndDetachTasksAndTemplates`, one batch each); deleting a webhook endpoint deletes its events (`webhookEvents.deleteByEndpoint`).
  - A bulk task change (`bulkUpdateTasksUseCase` in `task-flow.ts`) takes 1 to 100 distinct ids, checks that every task is the project's before changing any (an id that is missing or another project's is `400 task_not_found`: the ids come in the body, and a missing id that a body refers to is 400, while one the URL names is 404), and drops `expectedVersion`. Every task gets the rules of a change of its own, in the order given (`planTaskUpdate` in `manage-tasks.ts`, shared with the one-task update), but the tasks, their statuses, the assignee's membership and the category or milestone given are read once (`updateTasksWithHistoryUseCase`), and the changes, their events and their outbox rows are written in one batch (`BulkTaskRepository.updateMany`; a PostgreSQL transaction): all or nothing. A task another write changed in between fails its version guard, which rolls back the whole batch; the change starts again on the latest tasks, and after three tries it is `409 task_version_conflict` with that task, nothing written. 100 tasks take about a dozen database calls (one batch of roughly 130 to 150 statements) instead of 500 to 700. A task made from a closed GitHub issue gets progress 100, decided in `processGitHubWebhookUseCase`. Installing a plugin again enables it again, decided in `installPluginUseCase` (`PluginRepository.install` stores `enabled` as given); a plugin removed while it is being enabled or disabled is `404 plugin_not_installed` (it was a 500 before).
- **Unexpected errors**: answered with `500 { error: "internal_error", requestId }`. The message stays in the log under that id (the request's `cf-ray`), because it can describe the database.
- **Queue messages**: each type's required fields are checked before it is handled. A message without them fails and ends in the dead-letter queue.

Dates saved before these checks are not changed. To find task dates that are not a `YYYY-MM-DD`:

```sql
SELECT id, starts_on, due_on FROM tasks
WHERE (starts_on IS NOT NULL AND (length(starts_on) <> 10 OR starts_on NOT LIKE '____-__-__'))
   OR (due_on IS NOT NULL AND (length(due_on) <> 10 OR due_on NOT LIKE '____-__-__'));
```

## Lists and pages

- **Limits**: every list that takes a `limit` (REST `?limit=`, an MCP tool's `limit`) reads it in its use case with `listLimit(value, default, max)` (`core/src/domain/values/scalars.ts`). The number asked for has its fraction cut off and is kept from 1 to the list's maximum; none, `0`, or not a number gives the list's default. It never answers an error: a list is only read. Each list's default and maximum are the use case's, never the route's: a REST route passes `?limit=` on as sent (`limitParam` in `presentation/http/paging.ts`).

  | List                                                     | Default | Most |
  | -------------------------------------------------------- | ------- | ---- |
  | task comments (REST and MCP)                             | 20      | 50   |
  | task timeline                                            | 30      | 200  |
  | task history, audit log, webhook events, automation runs | 50      | 200  |
  | MCP task and wiki search                                 | 50      | 200  |
  | inbox, project notifications                             | 30      | 100  |
  | AI sessions, a session's activities                      | 50      | 200  |
  | tasks across projects                                    | 300     | 1000 |
  | project export rows                                      | 500     | 1000 |

  Until this version a limit with a fraction (`?limit=2.5`) reached the database as it was, and the task history, timeline, audit log, webhook events and automation runs answered it with an error; a project's notifications read `?limit=0` as 1 where every other list gives its default.

- **Cursors**: the forms that exist stay as they are, since clients use them: `?before=<createdAt>&beforeId=<id>` (comments, notifications, inbox: `pageParams` in `presentation/http/paging.ts`); `?before=<createdAt>` alone (task history, audit log); `?after=<next>` (export rows); `?offset=` (backup rows); an opaque `cursor` (MCP lists, backup files); `?changedSince=` with the `x-task-cursor` header (a project's task list). A new list pages newest first with `before` + `beforeId`, or by an opaque cursor when its order is not by time.
