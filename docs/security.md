# Security

What ProjectFlare checks, where, and what it leaves to whoever runs it. To report a vulnerability, see [SECURITY.md](../SECURITY.md).

## Requests

| Check                                                                                                                                        | Where                                     | Refused with                  |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ----------------------------- |
| Body size, before it is parsed: 33 MiB for an upload or a restored file, 2 MiB for a webhook, 16 MiB for a page of restored rows, else 4 MiB | `presentation/http/request-limits.ts`     | `413 request_too_large`       |
| Changes sent by another site (`Sec-Fetch-Site`, or `Origin` without it)                                                                      | `presentation/http/request-guards.ts`     | `403 cross_site_request`      |
| `Content-Type`: JSON, or `multipart/form-data` for an upload                                                                                 | the same                                  | `415 unsupported_media_type`  |
| Requests per minute and caller                                                                                                               | the same, with the `RATE_LIMITER` binding | `429 rate_limited`            |
| Who may call the route (core's access policy)                                                                                                | `core/src/domain/access-policy.ts`        | `403`, or `404` for outsiders |

- A script that sends no `Origin` and no `Sec-Fetch-Site` header works as before, but has to send `Content-Type: application/json`.
- Values are checked in `core` (value objects, `docs/architecture.md` **Input Checks**), the same for every way in: REST, MCP, automations, GitHub and generic webhooks, plugins and provisioning. The routes only read the body and headers and hand the values on; a value of the wrong type or size is `400` with its `field`, never stored and never a `500`.
- The rate limit is 600 requests a minute for each user, and for each address that calls webhooks, `/mcp` or `/api/cli/`. Cloudflare counts it per location and approximately: it stops floods, it is not a quota. Change it under `[[ratelimits]]` in `wrangler.toml`; without that table nothing is limited.
- The app's files get their headers, with a Content-Security-Policy, from `apps/web/public/_headers`. Scripts of other sites do not run, Cloudflare Web Analytics' automatic script included; add its host to `script-src` and `connect-src` to use it.

### Order of the Checks

The app's routes (`/api/`, `presentation/http/worker.ts`), `/api/cli/` (`cli-routes.ts`) and `/mcp` (`mcp/mcp-route.ts`) check a request in the same order, after its body size:

1. **Another site's change** (`403 cross_site_request`; `/mcp`: any other `Origin`). First, so that nothing is counted, looked up or recorded for it. `/mcp` also checks its `Content-Type` and `Accept` here: it reads nothing but a JSON-RPC message.
2. **Who is calling, and the rate limit.** The app's routes sign the person in through Cloudflare Access (`503 database_required` without a database, once the caller is known), then count their requests; `/api/cli/` and `/mcp` count the caller's address first, so that guessing tokens is limited too, then check the token (`authenticateTokenRequest`, `presentation/http/token-auth.ts`; `503 database_required` without a database).
3. **What is asked for**: the route (`404 not_found` off the table, or off `cliRoutes` under `/api/cli/`), or the MCP tool and its arguments.
4. **The audit log starts** for a write it records (`auditedWrites`, see [Audit Log](#audit-log)): every check below that refuses the write is recorded as a failure.
5. **A read-only token** (`403 token_read_only`).
6. **Who may do it**: core's access policy for the route's operation (`403`, or `404` for what is out of reach).
7. **A read-only instance** (`503 instance_read_only`, [limits.md](limits.md#read-only)).
8. **The body's `Content-Type`** (`415 unsupported_media_type`), then the route's handler.

At `/mcp`, steps 5 and 7 are one and come before 6: a write tool that the token or the instance does not allow is not offered, and calling it is `token_read_only`. Then the tool's arguments are checked against its schema. Both refusals are recorded as failed writes, as step 4 says (while the instance is read-only nothing is recorded).

## API Tokens Outside Access (`/mcp`, `/api/cli/`)

API tokens are the only way in that does not pass Cloudflare Access, at two paths the operator bypasses in Access: `POST /mcp` ([mcp.md](mcp.md)) and the REST routes under `/api/cli/` ([api-cli.md](api-cli.md)). Nothing else accepts a token.

- Under `/api/cli/` the Worker reads only `Authorization: Bearer <token>`. Access cookies, the Access JWT and the Access headers are never read there, so a Bypass for `/api/cli/` does not let a browser session or a forged Access header in, and a browser on another site cannot make a request with a token (it would have to set the header itself). A change also passes the cross-site and `Content-Type` checks above.
- The token is checked as at `/mcp`, by the same function (`authenticateTokenRequest` in `presentation/http/token-auth.ts`, which calls core's `authenticateTokenCallerUseCase`): known by its SHA-256 hash, not expired, not revoked, and its user still a member of the token's organization; every failure is the same `401 invalid_token` (`token_required` without one). The reason goes to the Worker's log, the token never does.
- `/api/cli/` serves an allow-list of twelve routes (`cliRoutes` in `presentation/http/cli-routes.ts`): the token's profile, projects, statuses, tasks, comments and wiki pages. Every other path under it is `404`, valid token or not: members, invitations, tokens, settings, integrations, webhooks, exports, backups, the system and deleting are never reachable with a token. Adding a route there makes it reachable without Access, so it needs a review.
- Each route is authorized by core's access policy as its `/api` twin, narrowed by the token: reading only for a read-only token (`403 token_read_only` for any other method), only the token's organization and projects (others `404`), never more than the user's roles.
- Every change through `/api/cli/`, done or refused, is in the audit log (`source = 'cli'`, the token id, field names only).

## Attachments

- Images (PNG, JPEG, GIF, WebP, AVIF, HEIC) and videos (MP4, QuickTime, WebM) are accepted. The type is read from the file's content, and that type is stored. SVG is refused, since it can carry scripts.
- Files are served from the app's own origin after the project's access check, with `nosniff` and a CSP that sandboxes them. A stored file whose type is not in the list (for example one that came with a restored backup) is downloaded as bytes instead of opened.
- The browser asks the server again before it shows a kept copy, so someone removed from a project no longer sees its files.

## Images in Markdown

- Task descriptions, comments, wiki pages and announcements may hold Markdown images, and text synced from GitHub (issue bodies and comments by anyone, on a public repository) does too. An image from another site would tell that site who viewed it, when, from which address, and the instance's host name.
- So only images on the app's own origin (relative URLs such as attachments, `/api/attachments/…`) load at once. An image from any other host shows a placeholder with its host as a plain link and a **Load external image** button; clicking it loads that one image, sent without a `Referer`. Nothing is remembered: the next view asks again.
- The CSP (`img-src 'self' https: data: blob:`) still allows https images, so a clicked image can load. Raw HTML in Markdown is not rendered, and `javascript:` and `data:` URLs are removed.

## GitHub

- A repository belongs to the first organization that records it, with or without a project: another organization cannot record or link it. Linking it to no project does not give it up. Two organizations linking the same repository at the same moment cannot both succeed: the write checks again itself. To move it, delete it in the first organization (**Release** next to it under **Integrations → GitHub**, or `DELETE /api/workspaces/:workspaceId/github/repositories/:repositoryId`, an organization admin), then link it in the other.
- Each organization has its own webhook URL, `/api/webhooks/github/<id>`, and secret. An organization admin makes the secret under **Integrations → GitHub** (`POST /api/workspaces/:workspaceId/github/webhook`); it is shown once, and making another one replaces it at once. Both are recorded in the audit log, without the secret. A delivery to that URL, signed with that secret, changes only that organization's repositories; a repository it has not recorded is ignored, even if another organization recorded it first.
- The installation-wide URL, `/api/github/webhook`, signed with `GITHUB_WEBHOOK_SECRET`, still works. Its deliveries carry no sign of their organization: they go to whichever organization recorded the repository first, so an organization can record a repository that nobody has yet and receive its events. **When the installation hosts organizations that do not trust each other, use only the organizations' own URLs**: in GitHub, give each repository's (or GitHub organization's) webhook the URL and secret of the organization it belongs to, and remove webhooks that use the installation-wide URL and secret.
- An organization's secret is not stored: it is derived from `GITHUB_WEBHOOK_SECRET` and a random value kept for the organization, because checking a signature needs the secret itself and the installation has no key to encrypt stored secrets with. The database alone does not give the secrets away. Changing `GITHUB_WEBHOOK_SECRET` changes every organization's secret: each organization then makes a new one. A backup does not keep them: after a restore, organizations make new secrets.
- Members see the repositories linked to projects they can open, and those linked to none; organization admins see all.
- A repository is linked only by an owner and name GitHub allows (an owner of 39 characters, a repository of 100); its URL is always `https://github.com/owner/name`, and a URL that is sent must name that same repository. A signed delivery whose `X-GitHub-Event`, `X-GitHub-Delivery` or `action` is not a short token (100 characters of letters, digits, `_`, `-`, `.`) is `400 invalid_github_delivery` and not stored. A synced comment follows the rules of any comment (100,000 characters, not blank); one that does not is skipped (`invalid_comment`).
- A webhook changes the project its repository is linked to, and nothing else. A pull request moves only the tasks of that project linked to issues of its own repository that it closes with a GitHub closing keyword (`Fixes #12`), never a task of another project or linked to another repository's issue.
- Only pull requests by the repository's owners, organization members and collaborators (`author_association` `OWNER`, `MEMBER`, `COLLABORATOR`) move tasks. Anyone can open a pull request on a public repository and change its text up to the merge (an auto-merge included) and after it, so other authors' pull requests move nothing; GitHub itself closes the issues of a merged pull request, and that issue event moves the task. Issue references in HTML comments or code are ignored, text edited after the merge is ignored, and an open pull request never moves a finished task back.
- `GITHUB_WEBHOOK_SECRET` is one secret for the whole installation. Whoever knows it can send events for any linked repository through the installation-wide URL, and work out every organization's secret, so give it only to people you trust with all of them. Organizations need only their own secrets.

## Webhooks and Notifications Sent Out

- URLs must be `https`, with a public host name: no IP address, `localhost`, or internal name (`.local`, `.internal`, …). They are checked when saved and when sent.
- The URL that is saved is the one that was checked (trimmed), never the text as sent.
- A channel type is `webhook`, `slack` or `lark`; any other is `400 invalid_channel_type`, not a webhook.
- Redirects are not followed. A `302` or `303` counts as delivered (Google Apps Script answers so); a `301`, `307` or `308` as failed: enter the new URL.
- After it is saved, a notification channel's URL is shown by its host only. An automation's webhook URL is shown to the project's admins, and exports hold only its host.
- Notification text comes from task titles, GitHub issue titles, webhooks and display names, so it is not trusted. In a Slack channel's message (`text`, the blocks and the context) `&`, `<` and `>` are escaped, so a title cannot mention `<!channel>`, `<!here>` or a person (`<@U…>`), or hide a link as `<url|label>`. In every channel type, `@everyone`, `@here`, `@channel` and `@all` get a zero-width space after the `@`, so no chat tool reads them as a mention of everyone. The `text` of a generic webhook or Lark channel is posted as it comes by tools such as Mattermost, Discord's Slack-compatible URL and Lark-compatible bots, which show HTML entities literally, so there `<` and `>` become the look-alikes `‹` and `›` (no `<!channel>`, `<!here>`, `<!all>`, `<@U…>`, `<url|label>` or Lark `<at …>` tag survives), and a zero-width space after `]` before `(`, `[` or `:` breaks Markdown masked links (`[label](url)`, `[label][ref]`, `[ref]: url`). Plain URLs stay visible as written. A generic webhook's `title`, `body` and `source` fields stay as written, for programs.
- The project export's `tasks.csv` puts a `'` before a cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return, so a spreadsheet shows it as text instead of running it as a formula (OWASP's CSV injection guidance). The CSV import takes that `'` off again (see `docs/csv-import.md`).
- To change a leaked webhook token or channel URL, make a new one and delete the old one under **Integrations**. Deleting works at once.

## Organizations

- Nobody is kept in an organization against their will. Someone who already belongs to an organization joins
  another only by accepting its invitation on the invitation page (`POST /api/invite/:token/accept`); signing in
  accepts invitations by itself only for someone who belongs to none yet. Any member can leave an organization
  under **Personal settings → Memberships** (`POST /api/workspaces/:workspaceId/leave`, not with an API token),
  except its last owner. Leaving also revokes the organization's open invitations for their email.
- Any organization owner or admin can create organizations, at most 50 owned per person
  ([limits.md](limits.md#organizations)). `/api/me` and `/api/workspaces` read only the caller's own memberships, so
  their cost does not depend on how many organizations the instance has.

## Audit Log

Organization admins read it at `GET /api/workspaces/:id/audit-logs`. It records, with who did it and whether it was refused:

- the first owner, invitations (sent, accepted, revoked), roles, and members added, removed or leaving
- API tokens created and revoked, every MCP write, and every write through `/api/cli/`
- plugins, GitHub links, webhook endpoints, notification channels and automations changed
- projects created, changed and exported, and system updates requested

Starting a project export is `POST /api/projects/:projectId/export` (not GET), so an image or link in Markdown cannot make a member's browser start one and write a `project.export` entry in their name: an `<img>` sends only GETs, and a POST from another site is refused as cross-site.

It holds ids and roles, never tokens, URLs or addresses. Reading is not recorded. Refused sign-ins and API tokens are only in the Worker's log, because anyone can cause them. A refused change is recorded only for members of the organization; a refused MCP write (a read-only token, or arguments that do not fit the tool's schema) is recorded for the token's organization, keeping only the argument names the tool knows. While the instance is read-only nothing is written to the log, refusals included ([limits.md](limits.md#read-only)). The writes are listed once for every way in, in `auditedWrites` (`presentation/http/route-audit.ts`): the app's routes, `/api/cli/` and MCP (each write tool is recorded with its REST route's entry, named after the tool) record them through the same `auditing` function.

## Left to You

- Cloudflare Access: its policy, session length and cookie settings. Set the cookie to `HttpOnly` and `SameSite=Lax` or stricter as a second line behind the cross-site check.
- Losing access: a person removed in Access can no longer sign in, but their API tokens work until you remove them from the organization or revoke the tokens, because `/mcp` and `/api/cli/` are reached without Access.
- Worker secrets: set them with `wrangler secret put`, never in `wrangler.toml`.
