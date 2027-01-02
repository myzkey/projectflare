# REST API for Command-Line Clients (`/api/cli/`)

Scripts and command-line clients call ProjectFlare's REST API under `/api/cli/` with an API token. It serves a short list of the app's own routes, with the same JSON: `/api/cli/<rest>` answers as `/api/<rest>` does in the browser. The rest of `/api` stays behind Cloudflare Access.

## Set Up

1. In Cloudflare Access, add an application for the path `/api/cli/` with a **Bypass** policy. Do not bypass `/api` or anything else: only `/api/cli/` takes tokens, and the browser app's `/api` still needs Access.
2. In ProjectFlare, open **Account → API tokens (Remote MCP)** and create a token: the same tokens work for [Remote MCP](mcp.md) and here. It is shown once. Give it **Read only** unless the client changes things, and only the projects it needs.
3. Send it with every request:

```sh
curl -H "Authorization: Bearer pft_..." https://pm.example.com/api/cli/me
```

## Authentication

- Only `Authorization: Bearer <API token>` is read. A Cloudflare Access cookie, an Access JWT (`Cf-Access-Jwt-Assertion`), the Access email headers and `x-projectflare-token` are ignored under `/api/cli/`: a request without the header is `401` even from a signed-in browser.
- The token is checked as at `/mcp`: it must be known, not expired, not revoked, and its user must still belong to the token's organization.
- A change that another site's page makes a browser send (`Sec-Fetch-Site`, or `Origin` without it) is `403 cross_site_request` before the token is looked up, and is not audited. The checks run in the same order as for the app's routes and `/mcp` ([security.md](security.md#order-of-the-checks)).
- Every refusal is `401` with `WWW-Authenticate: Bearer realm="ProjectFlare CLI"`: `token_required` when no token was sent, `invalid_token` for every other reason (unknown, expired, revoked, user removed). Which one it was is written to the Worker's log, never the token.

## What a Token Can Do

A token acts as the person who created it and never has more than that person's current roles (a viewer's write token still cannot edit). On top of that:

- a **read only** token can only `GET`; any other method is `403 token_read_only`;
- a token reaches only its own organization, and only its projects when it names some: other projects, and their tasks and wiki pages, answer `404` as if they did not exist, and lists leave them out.

## Routes

| Route under `/api/cli/`                   | Same as                                       | Token |
| ----------------------------------------- | --------------------------------------------- | ----- |
| `GET /me`                                 | `GET /api/me`, plus `token`                   | read  |
| `GET /projects`                           | `GET /api/projects`                           | read  |
| `GET /projects/:projectId`                | `GET /api/projects/:projectId`                | read  |
| `GET /projects/:projectId/statuses`       | `GET /api/projects/:projectId/statuses`       | read  |
| `GET /projects/:projectId/tasks`          | `GET /api/projects/:projectId/tasks`          | read  |
| `POST /projects/:projectId/tasks`         | `POST /api/projects/:projectId/tasks`         | write |
| `GET /tasks/:taskId`                      | `GET /api/tasks/:taskId`                      | read  |
| `GET /workspaces/:workspaceId/tasks/:key` | `GET /api/workspaces/:workspaceId/tasks/:key` | read  |
| `PATCH /tasks/:taskId`                    | `PATCH /api/tasks/:taskId`                    | write |
| `GET /tasks/:taskId/comments`             | `GET /api/tasks/:taskId/comments`             | read  |
| `POST /tasks/:taskId/comments`            | `POST /api/tasks/:taskId/comments`            | write |
| `GET /projects/:projectId/wiki`           | `GET /api/projects/:projectId/wiki`           | read  |
| `GET /projects/:projectId/wiki/search`    | `GET /api/projects/:projectId/wiki/search`    | read  |
| `GET /wiki/:pageId`                       | `GET /api/wiki/:pageId`                       | read  |

Everything else under `/api/cli/` is `404 not_found`, whatever the token: members, invitations, tokens, settings, integrations, webhooks, exports and backups, the system, and deleting are only in the app. The list is `cliRoutes` in `packages/cloudflare/src/presentation/http/cli-routes.ts`; each route keeps the access rule of its `/api` route (core's access policy).

`GET /me` is the token's user, the token's organization with its name and the user's role (`workspaces: [{ id, name, role }]`), and `token: { id, workspaceId, accessLevel, projectIds }` (`projectIds` null: every project the user can open). It never holds the token or its hash.

`GET /projects/:projectId/wiki/search?query=&limit=&cursor=` searches the wiki as the MCP tool `projectflare.wiki.list` does: `{ items, hasMore, nextCursor }`, at most `limit` pages (50 by default, at most 200), each with the first 200 characters of its body as `excerpt` instead of the body; `nextCursor` goes back as `cursor`. Without `query` it lists every page. Until this version, REST had no wiki search.

## Requests and Answers

- JSON, camelCase keys, exactly as the browser's routes answer. A change sends `Content-Type: application/json` (otherwise `415 unsupported_media_type`), at most 4 MB ([limits.md](limits.md)).
- Errors are `{ "error": "<code>", ...details }`, as everywhere in `/api`. `401` no or bad token, `400` a bad request, an id in the body that names nothing among them (`task_not_found`, `category_not_found`, `milestone_not_found`, `parent_task_not_found`: the code of what is missing), `403` the token or the user's role does not allow it (`token_read_only`, `forbidden`), `404` a route off the list, or something the URL names that is not there or out of reach, `409` a conflict (`task_version_conflict`), `413`, `415`, `429 rate_limited` (with `Retry-After`), `503 instance_read_only` while the instance is read-only, `500 internal_error` with a `requestId`. Every answer carries `x-request-id`.
- Task list paging works as in the app: `GET /projects/:projectId/tasks` gives the whole list (at most 10,000 tasks a project) without descriptions, and the header `x-task-cursor`. `?changedSince=<cursor>` then gives only the tasks written since, with the next cursor, or `{ "reset": true }` when the list must be read whole again ([limits.md](limits.md), "Changes of the task list"). `GET /tasks/:taskId` gives one task whole; `GET /workspaces/:workspaceId/tasks/:key` gives the same by its key (`PF-12`), `404 task_not_found` for a key that names no task or one out of the token's reach.
- Comments come newest first: `?limit=` (default 20) and `?before=<createdAt>&beforeId=<id>` of the last one for the next page.
- `PATCH /tasks/:taskId` takes `expectedVersion` like the app; a change made against an older version is `409 task_version_conflict` with the task as it is now.

## Field Names

A request's fields are camelCase. The fields below also take their snake_case spelling (`dueOn` or `due_on`), for older scripts and the webhooks; every other field takes its camelCase name only. A field is sent when the body has its key, even as `null` (which clears it on a change); when both spellings are sent, the camelCase one is read. The server reads them with `field` (`packages/cloudflare/src/presentation/http/request-body.ts`), the same way for `/api`, `/api/cli/` and MCP.

| Request                                                | Fields that also take snake_case                                                                                                                                                                                                                 |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| create a task                                          | `assigneeUserId`, `startsOn`, `dueOn` (also the older `dueDate`, read when `dueOn` is empty), `parentTaskId`, `categoryId`, `categoryName`, `milestoneId`, `milestoneName`, `milestoneDueOn`, `externalUrl`, `githubIssueUrl`, `backlogIssueUrl` |
| change a task, or several (`patch`)                    | `assigneeUserId`, `startsOn`, `dueOn`, `parentTaskId`, `categoryId`, `milestoneId`, `expectedVersion` (`categoryName` and `milestoneName` are camelCase only)                                                                                    |
| add a dependency                                       | `dependsOnTaskId`                                                                                                                                                                                                                                |
| create or change a wiki page                           | `bodyMarkdown`, `parentPageId`, `expectedRevision`                                                                                                                                                                                               |
| move a wiki page; restore a revision                   | `parentPageId`, `beforePageId`; `expectedRevision`                                                                                                                                                                                               |
| create or change a project                             | `startsOn`, `dueOn`, `githubRepositoryUrl`                                                                                                                                                                                                       |
| create or change a status                              | `isDone`, `isArchived`, `isReview`                                                                                                                                                                                                               |
| create or change a milestone                           | `dueOn`                                                                                                                                                                                                                                          |
| link a GitHub repository                               | `projectId`, `repositoryUrl`                                                                                                                                                                                                                     |
| webhook endpoint; notification channel; plugin install | `defaultPriority`; `channelType`, `targetUrl`; `pluginId`, `approvedCapabilities`                                                                                                                                                                |

Until this version, creating a task read `assigneeUserId` in camelCase only and `external_url`, `github_issue_url`, `backlog_issue_url` in snake_case only; changing a task read `assigneeUserId`, and the wiki read `expectedRevision`, `parentPageId` and `beforePageId` (moving a page), in camelCase only. Each now takes both spellings. Where a task's creation got both spellings of `startsOn`, `parentTaskId`, `categoryId` or `milestoneId`, it read the snake_case one; it now reads the camelCase one.

## Limits, Read-Only, Managed Mode

- Rate limit: per calling address (as `/mcp`), before the token is looked up, so guessing tokens is limited too.
- While the instance is read-only, `GET` works and every change is `503 instance_read_only`, not audited ([limits.md](limits.md#read-only)).
- In managed mode `/api/cli/` answers like `/mcp`: nothing until the instance is provisioned, then API tokens only (the sign-in token of the identity provider is not one).
- Without a database there are no tokens: `503 database_required`.

## Audit

Every change, done or refused, is recorded in the organization's audit log with `source = 'cli'`, the token id, the actor type `token`, an operation id and only the names of the body's fields, never their values. Its actions are those of the matching MCP tools: `tasks.create`, `tasks.update`, `comments.create`. Reads, routes off the list and requests without a valid token are not recorded (refused tokens are in the Worker's log). The task's own history records the change as made by the token (`actor_type = 'token'`, `source = 'api'`) under the same operation id. Admins read the entries at `GET /api/workspaces/:id/audit-logs?source=cli`.
