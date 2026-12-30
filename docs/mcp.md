# Remote MCP

ProjectFlare serves a [Model Context Protocol](https://modelcontextprotocol.io) endpoint at `POST /mcp` (Streamable HTTP, stateless, JSON responses). AI agents use it to read and change projects, tasks, comments and wiki pages.

## Set Up

1. In Cloudflare Access, add an application for the path `/mcp` with a **Bypass** policy. MCP clients cannot sign in to Access; they authenticate with a ProjectFlare API token instead, and every request without a valid token is refused. Scripts and command-line clients use the same tokens with the REST routes under `/api/cli/`, which need a Bypass of their own ([api-cli.md](api-cli.md)).
2. In ProjectFlare, open **Account → API tokens (Remote MCP)** and create a token. It is shown once.
3. Configure the client, for example:

```json
{
  "mcpServers": {
    "projectflare": {
      "type": "http",
      "url": "https://pm.example.com/mcp",
      "headers": { "Authorization": "Bearer pft_..." }
    }
  }
}
```

## Tokens

| Setting  | Meaning                                                                                                                                                                                                                                                                                   |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Access   | **Read only** tokens do not even list the write tools. **Read and write** may change content.                                                                                                                                                                                             |
| Projects | All projects you can open, or only the ones you choose. Others answer as if they did not exist.                                                                                                                                                                                           |
| Expiry   | 30, 90 or 365 days. Revoke a token at any time; it stops working immediately.                                                                                                                                                                                                             |
| Purpose  | `general` (every token above). `ai_activity`: a recording token, which only reports AI Activity to the projects it names; it lists and runs only `projectflare.ai_activity.publish` (other tools: `token_purpose`) and no `/api/cli/` route. See [ai-activity.md](ai-activity.md#access). |

A token acts as the person who created it and never has more than that person's current roles: a viewer's write token still cannot edit, and a token stops working when its owner leaves the organization. Tokens cannot manage the organization (members, plugins, tokens). Only the token's SHA-256 hash is stored.

## Tools

| Tool                                                              | Access | Same rule as REST route                      |
| ----------------------------------------------------------------- | ------ | -------------------------------------------- |
| `projectflare.projects.list`, `projectflare.projects.get`         | read   | `GET /api/projects[/:id]`                    |
| `projectflare.tasks.list` (search)                                | read   | `GET /api/projects/:id/tasks`                |
| `projectflare.tasks.get`                                          | read   | `GET /api/tasks/:id`                         |
| `projectflare.tasks.create`                                       | write  | `POST /api/projects/:id/tasks`               |
| `projectflare.tasks.update`, `.set_status`, `.assign`, `.set_due` | write  | `PATCH /api/tasks/:id`                       |
| `projectflare.comments.list`, `projectflare.comments.create`      | r / w  | `/api/tasks/:id/comments`                    |
| `projectflare.wiki.list` (search), `.get`, `.create`, `.update`   | r / w  | `/api/projects/:id/wiki`, `/api/wiki/:id`    |
| `projectflare.dependencies.list`                                  | read   | `GET /api/{tasks,projects}/:id/dependencies` |
| `projectflare.notifications.send`                                 | write  | `POST /api/projects/:id/notifications`       |
| `projectflare.ai_activity.publish`                                | report | `aiActivity.report`: recording tokens only   |

Each tool is authorized as the operation of its REST route, by the same access policy in core (`authorizeOperation`), and calls the same action as that route (`presentation/actions.ts`), so MCP has no business logic or permission rules of its own.

`projectflare.tasks.list` and `projectflare.wiki.list` search in the database and return at most `limit` results (default 50, at most 200). Their text is the list, as before; `structuredContent` adds `hasMore` and `nextCursor`, which goes back as `cursor` for the next page. A cursor the server did not make is refused as `invalid_cursor`. `query` matches text anywhere in the title or the description (the Markdown body for wiki pages): A–Z ignore case, other letters match as written (the same on D1 and PostgreSQL), and `%`, `_` and `\` match themselves. A wiki result carries the first 200 characters of its body as `excerpt` instead of the body; a task result carries the first 200 characters of its description as `description_excerpt`, with `description` null (`GET /api/projects/:id/tasks` gives only the null). `projectflare.tasks.get` and `projectflare.wiki.get` return the whole text. Until this version, `projectflare.tasks.list` returned whole descriptions.

`projectflare.comments.list` pages the same way: at most `limit` comments (default 20, at most 50), newest first, with `hasMore` and `nextCursor` in `structuredContent`; pass `nextCursor` back as `cursor` for older ones. Its text is the list, as before. Until this version it gave only the newest page.

Tool failures come back as results with `isError: true` and `structuredContent.error = { code, status }`, so the agent can read them.

Arguments are checked against each tool's published schema before the tool runs: required and unknown arguments, types, `enum`, `minimum`/`maximum`, `minLength`/`maxLength` and `pattern`. A wrong one is refused as `invalid_argument:<name>`. Values the schema cannot express, such as a date that exists, are checked by the same use case as the REST route, so the error code is the same (for example `invalid_date`).

## Audit

Every write tool call, successful or refused, is recorded in `audit_logs` with `source = 'mcp'`, the token id, the tool name and an operation id. Refused includes calls stopped before the tool runs: a write tool called with a read-only token (`token_read_only`) or with arguments that do not fit its schema (`missing_argument:…`, `invalid_argument:…`). Only the argument names the tool knows are kept, never their values. Reading tools, `projectflare.ai_activity.publish` (see [ai-activity.md](ai-activity.md#reporting)) and unknown tools are not recorded, and while the instance is read-only nothing is ([limits.md](limits.md#read-only)). Organization admins can read the log at `GET /api/workspaces/:id/audit-logs?source=mcp`. Creating and revoking tokens is audited too, as are changes of members and integrations (see [security.md](security.md#audit-log)).
