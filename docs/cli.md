# Command-line client

`projectflare` is ProjectFlare's official command-line client (package `@projectflare/cli`, in `packages/cli`). It lets
people use an instance from a terminal or a script, next to the Web UI and the [Remote MCP](./mcp.md) endpoint. This
page describes the package, its layers and the conventions every command follows (#219 of #218), the connection
profiles and credentials (#220, [Profiles](#profiles)), the HTTP client for `/api/cli` (#221, [Transport](#transport)),
and the first commands that talk to the server, how to install and connect the CLI and how to add a command (#222,
[Install](#install), [Connect to an Instance](#connect-to-an-instance), [Commands](#commands),
[Adding a Command](#adding-a-command)).

The package is not published to a registry yet (it stays `private: true` until the owner decides); install it from a
local build or a tarball ([Install](#install)).

## What the CLI Does, and What It Does Not

| Client     | For                                         | Talks to                                                      |
| ---------- | ------------------------------------------- | ------------------------------------------------------------- |
| Web UI     | People, everything including administration | `/api/*`, signed in through Cloudflare Access                 |
| Remote MCP | AI agents configured in an MCP client       | `POST /mcp` with an API token                                 |
| CLI        | People in a terminal, scripts, CI           | The REST routes under `/api/cli/...` with an API token (#221) |

The CLI is an external client. It holds no business rules, no database access and nothing of the Worker: it calls the
REST API under the token-authenticated prefix `/api/cli/...` with a Bearer API token, so the server applies the same use
cases, validation and permissions as for the Web UI. Its responses are the same JSON as the Web UI's REST responses
(camelCase keys). Cloudflare Access needs one Bypass application for the path `/api/cli/` only; the browser's `/api`
stays behind Access. What belongs to the CLI is local: argument parsing, help, output formats, exit codes,
configuration and credential storage on the machine, and talking to the operating system.

One exception, kept apart: `projectflare activity` (AI Activity, [ai-activity-client.md](ai-activity-client.md))
reports Claude Code sessions with `POST /mcp` and a recording token of its own, with its own settings file. The other
commands never use that token or `/mcp`, and nothing else depends on it.

## Requirements

- Node.js **22.12 or later** (`engines.node` of `packages/cli/package.json`). Node.js 22 is the oldest release line that
  still gets security fixes; 20 and older are not supported.
- npm (comes with Node.js) to install the tarball. Nothing else: the package has no runtime dependencies, so it installs
  without the network.
- Developing the CLI needs the repository's own toolchain (Node.js 26, pnpm, see [development.md](./development.md)).

| System  | Status                                                                                                                                                                                                                                                                             |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| macOS   | Checked: the built file with Node.js 22.12, 24.16 and 26.14 (arm64); the tarball install, `login`, `status --check`, `project list` and `logout` against a local Worker with Node.js 26.14. Tokens go to the login Keychain (the end-to-end run uses the file, to leave it alone). |
| Linux   | Covered by CI (ubuntu-latest): the tests, the built file on Node.js 22.12, the tarball install (`pnpm test:cli:pack`) and the end-to-end run (`pnpm test:e2e:cli`). Tokens go to the Secret Service when `secret-tool` is installed, else `PROJECTFLARE_TOKEN` or the file.        |
| Windows | Not tested. The CLI uses only Node.js built-ins and npm creates a `projectflare.cmd`, so it is expected to run, but there is no OS credential store support: use `PROJECTFLARE_TOKEN`, or `--insecure-storage file` (the 0600 mode is not applied there).                          |

## Build

```sh
pnpm build:cli                                # packages/cli/dist/projectflare.js
node packages/cli/dist/projectflare.js --help
```

`vite.cli.config.ts` bundles `packages/cli/src/bin.ts` with the Vite already used for the app into one executable ESM
file with a `#!/usr/bin/env node` line. Only `node:` built-ins stay imports, so the file runs alone: copy it anywhere
and run it with `node`. The version printed by `--version` is the `version` of `packages/cli/package.json`, put in at
build time; running the sources directly (`node packages/cli/src/bin.ts`) reports `0.0.0-dev`. The syntax target is
the lowest supported Node.js version, taken from `engines.node`. `dist/` is not committed.

The CLI never reaches the app's or the Worker's bundles: nothing outside `packages/cli` imports it, and it imports
nothing outside itself (`test/cli-package.test.ts`). It is type-checked on its own with Node.js types only
(`packages/cli/tsconfig.json`, part of `pnpm typecheck`) and excluded from the app's `tsconfig.json`.

## Install

The CLI is one file, `dist/projectflare.js`, that needs Node.js and nothing else.

**From a local build** (a checkout of this repository):

```sh
pnpm install && pnpm build:cli
node packages/cli/dist/projectflare.js --help         # run it in place
ln -s "$PWD/packages/cli/dist/projectflare.js" ~/.local/bin/projectflare   # or put it on PATH
```

**From a tarball**, the way a release candidate is handed to someone:

```sh
pnpm build:cli
pnpm --filter @projectflare/cli pack --pack-destination .    # projectflare-cli-0.1.0.tgz
npm install --global ./projectflare-cli-0.1.0.tgz            # anywhere with Node.js 22.12+; works offline
projectflare --version
```

The tarball holds `dist/projectflare.js`, `package.json`, `README.md` and `LICENSE` (`files` of package.json, and pnpm
adds the license). `private: true` keeps the package from being published by accident; it does not stop `pack` or
installing the tarball. Without global rights, give npm a prefix: `npm install --global --prefix ~/.local <tgz>` puts
`projectflare` in `~/.local/bin`.

**A release candidate**: bump `version` in `packages/cli/package.json`, `pnpm test:cli:pack` (it packs, installs the
tarball offline into an empty prefix, runs `--version` and `--help`, and uninstalls it), `pnpm test:e2e:cli`, then
hand out the tarball of `pnpm --filter @projectflare/cli pack`. Publishing to npm or Homebrew waits for the owner's
decision.

### Uninstall

```sh
projectflare logout                       # for each profile: deletes its token from the credential store
npm uninstall --global @projectflare/cli  # or delete the link/file you put on PATH
rm -rf ~/.config/projectflare             # profiles (and credentials.json of --insecure-storage file)
```

`$XDG_CONFIG_HOME/projectflare` when that is set, `%APPDATA%\projectflare` on Windows ([Files](#files)). Revoke the
tokens themselves in the web UI under **Account → API tokens (Remote MCP)**: a token deleted from this machine stays
valid on the server until it is revoked or expires. Remove `.projectflare.json` from repositories that no longer use
the CLI.

## Connect to an Instance

The CLI talks only to the REST routes under `/api/cli/` with an API token ([api-cli.md](./api-cli.md)). It does not
use the Remote MCP endpoint and needs no AI tool or AI Activity; a self-hosted instance needs two things once:

1. **Cloudflare Access**: add an Access application for the path `/api/cli/` of the instance's host with a **Bypass**
   policy. Bypass nothing else: `/api/cli/` accepts API tokens only, and the browser's `/api` stays behind Access.
   Without it, the CLI gets Access's sign-in page or a redirect instead of ProjectFlare's JSON ([Troubleshooting](#troubleshooting)).
2. **A token**: in the web UI open **Account → API tokens (Remote MCP)** and create one. It is shown once. Choose
   **Read only** unless you will change tasks, limit it to the projects you need, and give it an expiry. The token
   acts as you and never has more than your current roles.

Then log in and check:

```sh
projectflare login --url https://pm.example.com      # paste the token at the hidden prompt
projectflare status --check                          # asks the server who the token is
projectflare project list
```

`login` asks the server who the token is before it stores it ([Commands](#commands)). For a local instance (`pnpm
dev`, port 8787) add `--allow-insecure-localhost` to use `http://localhost:8787`.

### Token Handling

- The token is read from a hidden prompt, stdin (`--token-stdin`) or `PROJECTFLARE_TOKEN`, never from an argument, and
  is never printed: not by `login`, `status` or `--json`, not in errors (they are redacted, [Secrets](#secrets)).
- It is kept in the OS credential store ([Credential Storage](#credential-storage)) and sent only to the origin it was
  saved for, as `Authorization: Bearer`; a redirect is refused rather than followed.
- `logout` deletes it from this machine only; revoke it in the web UI to end it. A token past its expiry, revoked, or
  whose user left the organization is refused by the server (exit 4); log in again with a new one.

## Layers

```txt
packages/cli/src/
  bin.ts            composition root: Node.js adapters -> run()
  presentation/     commands, argument parsing, help, output (text, JSON envelope)
  application/      CLI use cases, errors and exit codes, redaction, ports, profiles and connection, server data
  adapters/         Node.js: stdout/stderr, TTY, prompts, environment, Ctrl-C, files, credential stores; the HTTP client
```

- **Presentation** (`presentation/`) declares the commands (`commands.ts`), parses and validates the command line
  (`arguments.ts`), prints help and results (`help.ts`, `output.ts`) and runs one command line (`run.ts`).
- **Application** (`application/`) holds what a command does once its input is valid (`describeVersion`, the use cases
  of `profiles.ts`, the connection of `connection.ts`, and in `server-data.ts` `listProjects`, `readTaskList`,
  `listTaskComments`), the checks of the values the CLI keeps (`values.ts`, `config.ts`), the error codes and exit
  codes, and secret redaction. It sees the machine only through the ports of `ports.ts`.
- **Ports** are minimal: `Io` (stdout, stderr, whether they are terminals), `Runtime` (versions, environment), `Input`
  (stdin, prompts), `ConfigFiles` (the two configuration files), `SecretStores` (credential stores),
  `ResolveConnection` (`() => Promise<{ origin, token, projectId?, profile? }>`, see
  [For the HTTP client](#for-the-http-client)) and `ApiClient` (one request to `/api/cli`).
- **Adapters** (`adapters/`) are the only code that touches `process`, files, other programs or the network:
  `node-process.ts`, `node-config.ts` (configuration files), `secret-stores.ts` (Keychain, libsecret, the token file)
  and `http-client.ts`, the `ApiClient` over `fetch`, given a `ResolveConnection`.

The CLI imports nothing from `packages/core`, `packages/cloudflare`, the UI packages, Workers APIs or a database
driver, not even types: those are server internals that can change in any release, and the CLI must keep working
against servers of other versions. What it shares with the server is the contract of the REST responses documented for
the `/api/cli/...` routes, read from the wire.

## Conventions

These hold for every command; `run` (`presentation/run.ts`) applies them, so a command only returns its result or
throws a `CliError`. `test/cli-conventions.test.ts` checks them.

### Commands and Arguments

A command is registered by adding it to `commands` in `presentation/commands.ts` with its name (one or more words, as
typed: `version`, later `task list`), a summary, its positionals and its options. Parsing uses `parseArgs` of
`node:util` in strict mode:

- An unknown command or option, a missing required argument, an extra argument or an option value of the wrong kind is
  a usage error (exit code 2). Nothing unknown is ignored.
- Global options (`--json`, `--no-input`, `--help`, `--version`) may come before or after the command. `--help` (or
  `projectflare help <command>`) shows the command's help, `--version` wins over everything else.
- After `--`, every argument is a positional, even one that starts with `-`.
- Business validation (what makes a task title valid, say) is the server's: the CLI checks the shape of the command
  line, and the server's REST errors (`{ "error": "<code>", ...details }`, as `jsonError` of
  `packages/cloudflare/src/presentation/http/responses.ts` writes them) are reported as they come.

Commands today: `help [command...]`, `version`, `login`, `logout`, `init`, `status`, `profile list`,
`profile use <name>` ([Profiles](#profiles)) and `project list` ([Commands](#commands)).

### Output Streams

- **stdout** carries the result only: the text a person asked for, or with `--json` the JSON envelope.
- **stderr** carries diagnostics: errors, hints, later warnings and progress. Scripts never need to parse it.
- Text errors read `projectflare: <message>`; usage errors add a hint to run `projectflare --help`.

### JSON Output

With `--json`, every run prints exactly one JSON document on one line on stdout, for success and failure alike, and
nothing on stderr:

```json
{ "ok": true, "data": { "name": "projectflare", "version": "0.1.0", "node": "v22.12.0", "platform": "linux-x64" } }
```

```json
{ "ok": false, "error": { "code": "unknown_command", "message": "Unknown command 'nope'." } }
```

`data` is the command's result; its shape is documented with each command and only gains fields. `error.code` is one
of the codes below; `message` is for people and may change. `--json` also turns prompts off. Even an error found while
reading the command line (an unknown option before `--json`, say) is reported as JSON when `--json` is on it.

### Exit Codes

| Code | Meaning                                                  | `error.code`                                                                                                      |
| ---- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 0    | Success                                                  |                                                                                                                   |
| 1    | Unexpected error (a bug, an unknown failure)             | `internal`                                                                                                        |
| 2    | Usage error: the command line is wrong                   | `unknown_command`, `unknown_option`, `invalid_argument`, `missing_argument`                                       |
| 3    | Configuration: missing, unreadable or invalid            | `invalid_config`, `profile_not_found`, `credential_storage_unavailable`                                           |
| 4    | No usable credential, or the token is refused or limited | `not_logged_in`, `credential_origin_mismatch`, `unauthenticated` (401), `permission_denied` (403)                 |
| 5    | Server or network failure                                | `network_error`, `timeout`, `rate_limited`, `unavailable`, `server_error`, `redirect_refused`, `invalid_response` |
| 6    | The server refused the request itself                    | `not_found` (404), `conflict` (409), `invalid_request` (400, 413, 415, 422)                                       |
| 130  | Cancelled with Ctrl-C (128 + SIGINT)                     | `cancelled`                                                                                                       |

Codes and `error.code` values are a contract: they only ever gain new values. A failure of a request to the server
also carries `error.details` in the JSON envelope (see [Errors of the Server](#errors-of-the-server)).

A 403 shares exit code 4 with a 401: both are fixed by another token or another user's rights, never by trying
again. `error.code` tells them apart (`unauthenticated`: log in again; `permission_denied`: a write token, or a role
that allows it). Exit code 6 is new beside the reserved 3 to 5: a missing task or a version conflict is an answer about
the request, not a failure of the server, and a script that retries on 5 must not retry those.

### Non-Interactive Use

A command may prompt only when its context says `interactive`. That is false with `--no-input` or `--json`, when stdin
or stdout is not a terminal (a pipe, a file, an agent's tool call), or when the `CI` environment variable is set (to
anything but `0` or `false`). Without a prompt, a command takes everything from its arguments and fails with a usage
error naming the option that is missing; it never waits for input.

### Cancellation

Ctrl-C (SIGINT) aborts the `signal` every command receives; `run` stops waiting at once and exits with 130 (`cancelled`).
Commands pass the signal to every wait (requests, timers, prompts) so their work stops too. A second Ctrl-C exits
immediately. A closed stdout (`projectflare --help | head -1`) ends the CLI quietly.

### Secrets

Errors never contain credentials. Option values are never echoed (`--token=…` is reported as `--token`), echoed
arguments are shortened, and every error message passes through `redact` (`application/redact.ts`) before it is
printed: ProjectFlare API tokens (`pft_…`), `Bearer`/`Basic` values, `user:password@` in URLs and `token=`, `secret=`,
`password=`, `api_key=` style values are replaced with `[redacted]`. Unexpected errors print their message, redacted,
never a stack trace.

## Transport

Commands reach the server only through the `ApiClient` port; `adapters/http-client.ts` implements it with the global
`fetch` of Node.js (no dependency):

- **URL**: `<origin>/api/cli<path>`, the origin taken from `ResolveConnection` (its own path, if any, is dropped). The
  origin must be `https://`; `http://` only for `localhost`, `127.0.0.1` and `[::1]` (development), and never with a
  `user:password@`. Otherwise the request is not sent: `invalid_config`, exit 3. The connection is resolved once,
  when the first request needs it, so `help` and `version` never need a profile.
- **Headers**: `Authorization: Bearer <token>`, `Accept: application/json`, `Content-Type: application/json` with a
  body (POST, PATCH), and the CLI's `User-Agent`.
- **Redirects are refused**, never followed (`redirect: "manual"`): a 3xx is `redirect_refused` (exit 5) and nothing is
  sent to its `Location`, so the token can never reach another origin. A redirect usually means Cloudflare Access in
  front of `/api/cli/` without the Bypass application ([api-cli.md](./api-cli.md#set-up)).
- **Timeout**: 30 s per attempt, until the whole body is read, combined with the command's Ctrl-C signal. Ctrl-C is
  `cancelled` (130), the timeout `timeout` (5).
- **Answers**: a 2xx must be JSON (`Content-Type` with `json`, and parseable); anything else, such as an HTML sign-in
  page, is `invalid_response` (5). Other statuses are mapped below.

### Errors of the Server

The server's errors are `{ "error": "<code>", ...details }` (`jsonError` of
`packages/cloudflare/src/presentation/http/responses.ts`). The CLI maps them by status:

| Status                        | `error.code`        | Exit | Server codes, for example                                             |
| ----------------------------- | ------------------- | ---- | --------------------------------------------------------------------- |
| 401                           | `unauthenticated`   | 4    | `token_required`, `invalid_token`                                     |
| 403                           | `permission_denied` | 4    | `token_read_only`, `forbidden`; or Access (no JSON)                   |
| 404                           | `not_found`         | 6    | `not_found` (also a route off the allow-list)                         |
| 409                           | `conflict`          | 6    | `task_version_conflict`                                               |
| 400, 413, 415, 422, other 4xx | `invalid_request`   | 6    | `invalid_json`, `payload_too_large`, validation codes                 |
| 429                           | `rate_limited`      | 5    | `rate_limited`, with `Retry-After`                                    |
| 503                           | `unavailable`       | 5    | `instance_read_only`, `instance_not_provisioned`, `database_required` |
| other 5xx                     | `server_error`      | 5    | `internal_error`, with a `requestId`                                  |
| no answer                     | `network_error`     | 5    | the system's code only (`ECONNREFUSED`, `ENOTFOUND`)                  |
| no answer in time             | `timeout`           | 5    |                                                                       |
| 3xx                           | `redirect_refused`  | 5    |                                                                       |
| 2xx that is not JSON          | `invalid_response`  | 5    | also a JSON answer of the wrong shape                                 |

The message names the server's code, the status and the request id (`x-request-id`), for example
`The API token is read only; this needs a token with write access (token_read_only, HTTP 403, request 0d6c…).`
With `--json`, `error.details` holds `status`, `serverError`, `requestId`, `retryAfterSeconds` (429, 503) and `server`:
the other details of the server's error that are plain strings, numbers or booleans (strings cut at 200 characters).
Never printed: the token, the request's headers, the response body (an HTML page, a task in a conflict), or a network
error's own message (it can hold the URL). Messages and details pass through `redact` as every error does.

### Retries

Only GET is retried, since it changes nothing: on a network failure (not a timeout), a 429 and a 503, at most twice
(three attempts). The wait is the server's `Retry-After` when it gives one, else 0.5 s then 1 s. A `Retry-After` longer
than 10 s is not waited for: the error is reported at once with `retryAfterSeconds`, so a script decides (the server's
own rate limit answers 60). 503s that a retry cannot change (`instance_read_only`, `instance_not_provisioned`,
`database_required`) are not retried. POST and PATCH are sent exactly once, whatever happens: a lost answer could hide a
task or a comment that was created, and the server has no idempotency key for them. Ctrl-C also ends a wait.

### Paging and Response Checks

What `/api/cli` pages is paged in `application/server-data.ts`; each helper checks the shape of the JSON it uses
(`invalid_response` otherwise) and passes the server's other fields on untouched. The checks are of the wire, not
business rules.

- `listProjects`: `GET /projects`, one answer; each project has `id`, `workspaceId`, `name`.
- `readTaskList(projectId, { since })`: the whole list (`GET /projects/:id/tasks`) and its `x-task-cursor`; with
  `since`, only the tasks written since (`?changedSince=`) and the next cursor; on `{ "reset": true }` the list is
  read whole again. At most 10,000 tasks (the server's own bound); each has `id`, `projectId`, `title`.
- `searchWiki(projectId, { query, limit, cursor })`: one page (`GET /projects/:id/wiki/search`), at most 200 items,
  each with `id`, `projectId`, `title`; `hasMore` a boolean, and a `nextCursor` when it is true. A cursor that comes
  back unchanged is `invalid_response`. The caller asks for the next page.
- `listTaskComments(taskId, { maxItems })`: newest first, pages of 50 (`?limit=50&before=<createdAt>&beforeId=<id>`
  of the last one) until a short page or `maxItems` (default 200, at most 1,000), with `truncated` when it stopped
  there. A page that does not move the cursor is `invalid_response`, never an endless loop.

Tests: `test/cli-http-client.test.ts` runs the client against a local `node:http` server (every error class, timeout,
refused connection, redirects, non-JSON, retries, cancellation, paging) and against the Worker itself with D1 and
PostgreSQL and real API tokens (the contract of [api-cli.md](./api-cli.md)).

## Libraries

The CLI uses no dependency; its code is small and Node.js built-ins cover it. The options compared:

| Need             | Chosen                            | Considered                              | Why                                                                                                                                                                                                   |
| ---------------- | --------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Argument parsing | `parseArgs` of `node:util`        | commander, yargs, cac, citty, clipanion | Strict parsing, short and long options, `--` are built in and stable since Node.js 20. The libraries add help and subcommands, which take about 100 lines here, and a dependency to audit and update. |
| Help text        | Own (`presentation/help.ts`)      | The parsers' generated help             | Follows the command registry; the JSON form of the help comes free.                                                                                                                                   |
| HTTP             | The global `fetch` of Node.js     | undici directly, got, ky, axios         | Built in since Node.js 18, with `AbortSignal.timeout`/`any` for timeouts and Ctrl-C and `redirect: "manual"`. The client, its error mapping, retries and paging are about 400 lines.                  |
| Bundling         | Vite (already in the repository)  | tsc, tsup, esbuild directly             | One self-contained file without a new tool. tsc would emit one file per module and need the package's `node_modules` at run time once there are dependencies.                                         |
| Colors, prompts  | `node:readline`, own hidden input | picocolors, @clack/prompts              | `login` asks two questions at most. A hidden prompt is the terminal's raw mode in about 30 lines (`adapters/node-process.ts`). No colors yet.                                                         |
| Credential store | The OS's own tools                | keytar, @napi-rs/keyring                | `security` (macOS) and `secret-tool` (libsecret) are run with the secret on stdin. The libraries need native builds per platform and Node.js version, which a single bundled file cannot carry.       |

## Profiles

A **profile** is one instance the CLI talks to, kept in the user's configuration: its origin, optionally a selected
project, and where its token is stored (never the token itself). Profiles keep instances apart: each token is stored
under its profile and origin, and is only ever sent to that origin.

```sh
projectflare login --url https://pm.example.com              # profile "default"; asks for the token (hidden)
projectflare login --profile work --url https://pm.work.example --project <projectId>
projectflare profile list                                    # * marks the default profile
projectflare profile use work                                # make "work" the default
projectflare status                                          # what a command would use, never the token
projectflare init --project <projectId>                      # write .projectflare.json in this directory
projectflare logout --profile work                           # delete the stored token
```

- `login` saves a token for one origin. The token is read from a hidden prompt, or from stdin with `--token-stdin`
  (`projectflare login --token-stdin < token.txt`), never from an argument: an argument is visible in the process list
  and the shell history, so there is no `--token` option. `--url` defaults to the profile's origin when logging in
  again; `--project` selects a project in the profile. The profile is chosen as for every command
  ([Precedence](#precedence)), else `default`; the first profile becomes the default one. Logging a profile in for
  another origin removes its old token. The token is checked with the server first (`GET /api/cli/me`, see
  [Commands](#commands)); create it under **Account → API tokens (Remote MCP)** ([api-cli.md](./api-cli.md)).
- `logout` deletes the profile's token from where it is stored and removes the reference from the profile (the
  profile's origin and project stay). It does not revoke the token: it stays valid on the server until it is revoked
  in the web UI under **Account → API tokens**. A `PROJECTFLARE_TOKEN` in the environment is not touched.
- `status` shows the profile, origin, project and where each comes from, the storage kind and whether a token would
  be sent (`credential.present`), with the reason when not. It never prints the token, and does not contact the
  server. It exits 0 whenever the configuration can be read; a script checks `credential.present` in `--json`.
  `status --check` also asks the server ([Commands](#commands)).
- `profile list` reads the configuration only (no credential store is opened); `profile use <name>` sets the default.
- `init` writes `.projectflare.json` in the working directory: the profile name (`--profile`, PROJECTFLARE_PROFILE,
  else the default profile) and the project (`--project`, else the profile's project, else a prompt). `--force`
  replaces an existing file.

### Files

| File                 | Where                                                                                                                                                                   | Holds                                                                           |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `config.json`        | The user configuration directory: `$XDG_CONFIG_HOME/projectflare` (absolute paths only), else `~/.config/projectflare` (macOS too); `%APPDATA%\projectflare` on Windows | Profiles and the default profile. Written 0600 in a 0700 directory, atomically. |
| `credentials.json`   | The same directory                                                                                                                                                      | Tokens, only with `--insecure-storage file`. 0600.                              |
| `.projectflare.json` | The working directory or the nearest parent, up to the repository root (the directory with `.git`)                                                                      | `profile` and `projectId` only. Meant to be committed.                          |

```json
{
  "version": 1,
  "defaultProfile": "work",
  "profiles": {
    "work": {
      "origin": "https://pm.work.example",
      "projectId": "p_123",
      "credential": { "storage": "keychain", "origin": "https://pm.work.example" }
    }
  }
}
```

```json
{ "profile": "work", "projectId": "p_123" }
```

Both files are read strictly: broken JSON, an unknown key, a wrong type, an `http://` origin that is not a loopback
address or a default profile that does not exist is exit code 3 (`invalid_config`) with the file's path and what is
wrong, never ignored. `.projectflare.json` may not name an origin, a URL, a token or a credential (exit 3, saying
why): a repository anyone can write to cannot send someone's token to another server. A `projectId` there needs a
`profile`, since a project id belongs to one instance.

### Precedence

| Value   | Taken from, first that is set                                                                                   |
| ------- | --------------------------------------------------------------------------------------------------------------- |
| Profile | `--profile` > `PROJECTFLARE_PROFILE` > `profile` of `.projectflare.json` > the default profile of `config.json` |
| Origin  | `PROJECTFLARE_URL` > the profile's origin. Never the repository file.                                           |
| Project | `--project` > `projectId` of `.projectflare.json`, when it names the selected profile > the profile's project   |
| Token   | `PROJECTFLARE_TOKEN` > the profile's stored token, only when it was saved for the origin in use                 |

- A stored token is bound to the origin it was saved for, normalized (scheme, lower-case host, port; the default port
  dropped; no path). If the origin in use differs (PROJECTFLARE_URL points elsewhere, or `config.json` was edited), the
  token is not sent: exit code 4, `credential_origin_mismatch`. The token's name in the store holds the profile and
  the origin (`work@https://pm.work.example`), so another origin cannot even find it.
- When PROJECTFLARE_URL points to another instance than the profile's, the profile's and the repository file's project
  ids are dropped too: one instance's project is never asked of another.
- Origins are HTTPS only. `http://` is accepted for `localhost`, `127.0.0.1` and `[::1]` only, and only when asked
  for: `login --allow-insecure-localhost`, or `PROJECTFLARE_ALLOW_INSECURE_LOCALHOST=1` with PROJECTFLARE_URL. URLs with
  a user name, password, path, query or fragment are refused.
- No profile and no PROJECTFLARE_URL is exit 3 (`profile_not_found`); a profile without a stored token, or an origin
  without a token, is exit 4 (`not_logged_in`).

### Credential Storage

| Storage     | Used                                              | How                                                                                            |
| ----------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `keychain`  | macOS, by default                                 | A generic password (service `projectflare`) in the login keychain, through `security`          |
| `libsecret` | Linux, by default when `secret-tool` is installed | The Secret Service (GNOME Keyring, KWallet), through `secret-tool` (package `libsecret-tools`) |
| `file`      | Only with `login --insecure-storage file`         | `credentials.json` in the configuration directory, 0600                                        |

The secret is given to `security` and `secret-tool` on their stdin, never in their arguments, which other users of
the machine can read in the process list (for `security`, the command goes to `security -i` on stdin).

Without an OS store (Windows, Linux without `secret-tool` or without a desktop session, containers) `login` fails
with exit code 3 (`credential_storage_unavailable`). Then either use `PROJECTFLARE_TOKEN`, or accept the file:

> **Risk of `--insecure-storage file`.** The token is a plain-text file. The 0600 mode keeps other users out, but
> every program running as you can read it, and it ends up in backups and synced home directories. Anyone with the
> file can act as you on that instance until the token expires or is revoked. Prefer a read-only token limited to the
> projects you need, an expiry, and the OS store where there is one. The CLI refuses the file when others can read it.
> On Windows the mode is not applied; the file is protected only by your user profile's permissions.

### Non-Interactive Use and CI

Set `PROJECTFLARE_URL` and `PROJECTFLARE_TOKEN` from the CI's secret store; no `login` and no file is needed:

```sh
PROJECTFLARE_URL=https://pm.example.com PROJECTFLARE_TOKEN=$PF_TOKEN projectflare status --json
```

A committed `.projectflare.json` still selects the project. To store a token from a script instead, pipe it:
`printf '%s' "$PF_TOKEN" | projectflare login --url https://pm.example.com --token-stdin`. Without a terminal,
`login` never prompts: without `--token-stdin` it fails with exit code 2 (`missing_argument`) and stores nothing.

### For the HTTP Client

`ResolveConnection` (`application/ports.ts`, implemented by `resolveConnection` of `application/connection.ts`) gives
a command its `Connection`: `{ origin, token, projectId?, profile? }`, from `--profile` and `--project` and the rules
above, without contacting the server. A command binds its request and hands it to the client:
`createHttpClient({ resolveConnection: () => resolveConnection(ports, { profile, project, signal }) })`. bin.ts gives
`run` that factory (`createApiClient`, with the `User-Agent` `projectflare-cli/<version>`), and a command reaches it
through `serverClient(context)` ([Adding a Command](#adding-a-command)). The client sends `Authorization: Bearer
<token>` to `origin` only, builds every URL as `origin + "/api/cli/..."`, and refuses a redirect to any other origin
instead of following it.

## Commands

The commands that talk to the server. Each is a few requests under `/api/cli/`, at most one of them a change; the
server decides what the token may see and do, and its refusals come back with the exit codes of [Errors of the Server](#errors-of-the-server).

### `login`

After reading the token, and before storing anything, `login` asks the server who it is (`GET /api/cli/me`):

| The server                                                                                       | `login`                                                                                                                       |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| accepts the token                                                                                | stores it, prints the user, the organization with your role, and the token's access and projects (`verification: "verified"`) |
| refuses it: 401 (unknown, expired, revoked, its user left) or 403                                | stores **nothing**, exit 4 (`unauthenticated`, `permission_denied`); the profile and any token it had stay as they were       |
| cannot answer: network, timeout, 5xx, 429, a redirect, an answer that is not ProjectFlare's, 404 | stores it with a warning on stderr (`verification: "unverified"`, `warning` with `--json`), exit 0                            |

The check comes before the store, so a refused token never replaces a working one. A server that cannot be reached
does not block `login` (a laptop offline, an instance being deployed): the server is the judge of a token and was not
asked, so the token is kept and the first command that reaches the server reports it. `--no-verify` skips the request
(`verification: "skipped"`).

```sh
$ printf '%s' "$PF_TOKEN" | projectflare login --url https://pm.example.com --token-stdin
Saved the token for https://pm.example.com in the macOS Keychain, profile 'default' (default).
Signed in as Alice <alice@example.com>.
Organization: Acme (ws_demo), role owner
Token: read only; projects prj_launch
```

With `--json`, `data` is `{ profile, origin, projectId, storage, default, previousOrigin, verification, identity,
warning }`; `identity` is `{ user: { id, name, email }, organization: { id, name, role }, token: { id, accessLevel,
projectIds } }` (`projectIds` null: every project you can open), or null when not verified. Never the token.

### `status --check`

`status` alone never contacts the server. `status --check` also asks `GET /api/cli/me` and adds
`server: { reachable: true, identity }` (null without `--check`). When the request fails, the command fails as the
request does: exit 4 for a refused token, 5 when the server cannot be reached, 3 or 4 before any request when there is
no profile or token. A script that wants to know whether its token still works runs `projectflare status --check --json`
and reads the exit code.

### `project list`

The projects the token can open (`GET /api/cli/projects`), in the server's order. A token limited to some projects
lists only those, and only the token's organization is ever listed: the server applies the limits, the CLI shows what
it gets.

```sh
$ projectflare project list
ID          KEY   NAME                   ORGANIZATION
prj_launch  CNM   Cloudflare Native MVP  Acme
$ projectflare project list --json | jq -r '.data[].id'
prj_launch
```

`--json` prints the envelope with `data` the list as the server answers it (`id`, `workspaceId`, `workspaceName`,
`name`, `key`, `slug`, and the rest of the project's fields, camelCase). Text from the server is printed with control
characters replaced (`presentation/table.ts`), so a project name cannot move the cursor or fake lines.

### `task list`

The project's open tasks (`GET /api/cli/projects/:id/tasks` and its statuses), ordered by status, then number. The
project is `--project`, `.projectflare.json` or the profile's; without one the command fails with exit 2
(`missing_argument`) before contacting the server.

| Option              | Lists                                                                                          |
| ------------------- | ---------------------------------------------------------------------------------------------- |
| (none)              | the tasks whose status is neither done nor archived                                            |
| `--all`             | every task                                                                                     |
| `--status <status>` | the tasks in that status, given by id or by name in any case (exit 2 if none or several match) |
| `--assignee <user>` | the tasks assigned to `me`, to `none`, or to a user id                                         |

```sh
$ projectflare task list
KEY    STATUS  PRIORITY  DUE         TITLE
CNM-3  Todo    low       -           Write the release notes
CNM-1  Doing   high      2027-01-15  Ship the CLI
$ projectflare task list --assignee me --json | jq -r '.data[].taskKey'
```

`--json` gives `data` the tasks shown, in that order, as the server lists them (`id`, `taskKey`, `number`, `title`,
`status` (the status id), `priority`, `assigneeUserId`, `dueOn`, ..., without descriptions). Columns are padded by
what a terminal shows, two columns for a wide (CJK) character.

### `task view`

One task whole (`GET /api/cli/tasks/:id`), named by its key (`CNM-12`, any case, looked up in the token's
organization through `GET /api/cli/workspaces/:id/tasks/:key`), by its number in the command's project (`12`), or by
its id. A task the token cannot reach is `not_found` (exit 6), as one that does not exist.

```sh
$ projectflare task view cnm-1
CNM-1  Ship the CLI

Status:    Doing
Priority:  high
...
```

`--json` gives `data` the task as the server answers it, with `description`. The description is printed line by line
with control characters replaced.

### `task create`

A new task in the command's project (`POST /api/cli/projects/:id/tasks`), its title the arguments joined by spaces.
Only the options given are sent; the server fills in the rest as for a task made in the app.

| Option                  | Sends                                                                 |
| ----------------------- | --------------------------------------------------------------------- |
| `--description <text>`  | `description`; `-` reads it from stdin (`--description - < notes.md`) |
| `--status <status>`     | `status`, the id of the status named by id or by name in any case     |
| `--priority <priority>` | `priority`: `low`, `medium`, `high` or `urgent`                       |
| `--assignee <user>`     | `assigneeUserId`: `me`, `none` or a project member's user id          |
| `--starts`, `--due`     | `startsOn`, `dueOn`: `YYYY-MM-DD`, or `none`                          |
| `--tags <a,b>`          | `tags`, split at commas; `''` for none                                |
| `--parent <task>`       | `parentTaskId`, the task named by key, number or id; `none`           |

```sh
$ projectflare task create Write the release notes --priority high --due 2027-01-15
Created CNM-4: Write the release notes
```

`--json` gives `data` the new task as the server answers it. A value the server refuses is `invalid_request` (exit 6)
and nothing is made; a read-only token is `permission_denied` (exit 4).

### `task update`

A change of one task (`PATCH /api/cli/tasks/:id`): the task named as for `task view`, then the options of `task create`
plus `--title` and `--progress <0-100>`. Only the fields given change; with none the command fails with exit 2 before
writing. The task is read first and the change is sent with its `expectedVersion`, once: when someone changed the task
in between, the server refuses it (`conflict`, exit 6, `task_version_conflict`) and nothing is overwritten; read it
again and retry.

```sh
$ projectflare task update CNM-4 --status done
Updated CNM-4: Write the release notes
```

### `comment list`

A task's latest comments (`GET /api/cli/tasks/:id/comments`, read newest first, 50 a page), the task named as for
`task view`. `--limit <n>` (1 to 1000, default 20) says how many; the text shows them oldest first, each as its
author, time (`(edited)` when changed since) and body, indented, with control characters replaced. When older ones
were left out, a line before them says so.

```sh
$ projectflare comment list CNM-4 --limit 2
Alice  2027-01-15 09:12:40
  Drafted; needs a review.

Bob  2027-01-15 10:03:11
  Looks good.
```

`--json` gives `data` `{ task: { id, taskKey }, comments, truncated }`: `comments` newest first as the server answers
them (`id`, `body`, `authorUserId`, `authorName`, `createdAt`, `updatedAt`), `truncated` true when older ones may
follow.

### `comment add`

A new comment on a task (`POST /api/cli/tasks/:id/comments`), sent once. Its text is the arguments after the task,
joined by spaces, or stdin when there are none or the text is `-` (`git log -1 --format=%B | projectflare comment add
CNM-4`); with neither, or with only spaces, the command fails with exit 2. The server checks the text (control
characters are `invalid_text`, exit 6); a read-only token is `permission_denied` (exit 4). `--json` gives `data` the
new comment.

### `wiki search`

The command's project's wiki pages whose title or Markdown holds the words given (`GET
/api/cli/projects/:id/wiki/search`; A–Z in any case, as the MCP tool `projectflare.wiki.list`), or every page with no
words: one page of results a request, `--limit <n>` (1 to 200, default 20) of them, never the whole wiki at once. When
more follow, the text ends with `More: --cursor <cursor>`, which gives the next page; the cursor is the server's, and
one it did not make is `invalid_cursor` (exit 6). A project the token cannot reach is `not_found` (exit 6).

```sh
$ projectflare wiki search setup --limit 2
ID       UPDATED              TITLE
wpg_12   2027-01-15 09:12:40  Setup guide
wpg_31   2027-01-14 18:03:11  Release notes

More: --cursor eyJ...
```

`--json` gives `data` `{ items, hasMore, nextCursor }` as the server answers it: each item with `excerpt`, the first 200
characters of its Markdown, and no `bodyMarkdown`.

```sh
cursor=
while :; do
  page=$(projectflare wiki search --project prj_a --limit 200 ${cursor:+--cursor "$cursor"} --json) || exit $?
  jq -r '.data.items[] | "\(.id)\t\(.title)"' <<<"$page"
  cursor=$(jq -r '.data.nextCursor // empty' <<<"$page"); [ -n "$cursor" ] || break
done
```

### `wiki view`

One wiki page whole (`GET /api/cli/wiki/:id`), by its id as `wiki search` gives it: its title, revision, last change,
parent page and id, then its Markdown line by line with control characters replaced. A page the token cannot reach is
`not_found` (exit 6), as one that does not exist. `--json` gives `data` the page as the server answers it, with
`bodyMarkdown`.

The CLI only reads the wiki: pages are created and changed in the app or with the MCP tools.

### Scripts and CI

```sh
export PROJECTFLARE_URL=https://pm.example.com PROJECTFLARE_TOKEN="$PF_TOKEN"   # no login, nothing written
projectflare status --check --json > /dev/null || exit $?                     # 4: token refused, 5: unreachable
projectflare project list --json | jq -r '.data[] | "\(.id)\t\(.name)"'
```

Every run prints one JSON document with `--json` and nothing on stderr; `--json`, `--no-input`, a pipe or `CI` turn
prompts off ([Non-Interactive Use](#non-interactive-use)). Retry on exit 5 only; 4 needs another token, 6 another
request.

## Troubleshooting

- **`redirect_refused` (exit 5) or `invalid_response` "not JSON" (exit 5)**: Cloudflare Access answers instead of
  ProjectFlare. Add the Bypass application for `/api/cli/` ([Connect to an Instance](#connect-to-an-instance)), and check
  that `--url` is the instance's origin, without a path.
- **`permission_denied` "Access was refused before ProjectFlare" (exit 4)**: the same, with a 403 from Access.
- **`unauthenticated` "refused the API token" (exit 4)**: the token is unknown, expired or revoked, or your user left
  the organization. Create a new one and `projectflare login` again. `token_required`: no token was sent (a proxy
  that drops `Authorization`?).
- **`permission_denied` "read only" (exit 4)**: the command changes something; create a token with write access.
  `forbidden`: your role in the project does not allow it, whatever the token.
- **`not_found` (exit 6) for a project you can see in the web UI**: the token is limited to other projects, or belongs
  to another organization.
- **`not_logged_in` or `credential_origin_mismatch` (exit 4)**: no token for this origin. `projectflare status` says
  which profile and origin are used and why; `PROJECTFLARE_URL` may point elsewhere than the profile.
- **`credential_storage_unavailable` (exit 3)**: no Keychain or `secret-tool`. Install `libsecret-tools`, use
  `PROJECTFLARE_TOKEN`, or `--insecure-storage file` ([Credential Storage](#credential-storage)).
- **`network_error` with `ECONNREFUSED`/`ENOTFOUND`, or `timeout` (exit 5)**: the host is wrong or unreachable from
  here; `login` stores the token anyway with a warning, `status --check` tells when it works.
- **`rate_limited` (exit 5)**: the instance's per-address limit; wait `retryAfterSeconds`.
- **`unavailable` `instance_read_only` (exit 5)**: an administrator made the instance read-only; reads still work.
- **`invalid_config` "must use https://" (exit 3)**: only `localhost` may be `http://`, with `--allow-insecure-localhost`.

## Adding a Command

Later commands (#224) follow `project list` (`presentation/project-commands.ts`):

1. **The request** goes in `application/server-data.ts`: a function that takes an `ApiClient` and a signal, sends the
   request to a route of [api-cli.md](./api-cli.md) (path segments through `apiPath`), and checks the fields the
   command uses (`recordWith`, `listOf`; `invalid_response` otherwise). No business rules: the server validates.
   A route the CLI needs but `/api/cli/` does not serve is added to `cliRoutes` on the server first, with its tests.
2. **The command** is a `Command` in a `presentation/*-commands.ts` file: its name (`task list`), summary, positionals
   and options (`profileOption`, `projectOption` of `presentation/server.ts` for the connection), and `run`, which
   calls the function with `serverClient(context)` and returns `{ data, text }`. `data` is the `--json` result
   (document its shape here; it only gains fields); `text` is for people, with `formatTable`/`plain` for anything
   the server sent. Throw `CliError` for what is wrong with the command line (exit 2); everything else comes from the
   client.
3. **Register** it in `commands` of `presentation/commands.ts`. Help, `--json`, `--no-input`, exit codes, redaction
   and Ctrl-C come from `run`.
4. **A write** (POST, PATCH) is sent once, never retried; pass the server's `expectedVersion` where it has one, and
   prompt only when `context.interactive`.
5. **Test** it through `run` against the Worker (`test/cli-login-status.test.ts` and its neighbours, on `test/support/cli-worker.ts`: `createApiClient` over `worker.fetch`,
   D1 and PostgreSQL, real tokens), including what the server refuses, and check no token is printed. Add it to the
   end-to-end run when it is part of everyday use. Document it under [Commands](#commands).

## Tests

| What                                                                                                                                                           | Where                                                         | Runs                         |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ---------------------------- |
| Conventions, profiles, the HTTP client, the built bin                                                                                                          | `test/cli-{conventions,profiles,http-client,package}.test.ts` | `check` job (`pnpm test`)    |
| The commands against the Worker (D1, PostgreSQL), read-only, expired, revoked and viewer tokens                                                                | `test/cli-{login-status,task,comment-wiki}.test.ts`           | `check` and `postgres` jobs  |
| Pack, install the tarball offline into a fresh prefix, run, uninstall                                                                                          | `pnpm test:cli:pack` (`scripts/cli/pack-smoke.ts`)            | `cli` job of static-analysis |
| The built CLI against `wrangler dev` (login, status --check, project list, task list, view, create and update, comments, a scoped and a revoked token, logout) | `pnpm test:e2e:cli` (`scripts/e2e/cli.ts`)                    | `playwright` job of e2e      |

`pnpm test:e2e:cli` starts its own Worker on port 8841 (`CLI_E2E_PORT`) with a fresh database in `.wrangler/e2e-8841`
(never `pnpm dev`'s 8787 or `.wrangler/state`), creates the tokens through the REST API as the development user, runs
`packages/cli/dist/projectflare.js` with an empty home and `--insecure-storage file`, and removes the server, the
state directory and its temporary files afterwards, also when it fails. `E2E_SKIP_BUILD=1` reuses the app's `dist/`,
`CLI_SKIP_BUILD=1` the CLI's. It takes about 15 s once the app is built.

A new dependency is added only when a later issue needs it, under the rules of [licensing.md](./licensing.md), and
recorded here.
