# Command-line client

`projectflare` is ProjectFlare's official command-line client (package `@projectflare/cli`, in `packages/cli`). It lets
people use an instance from a terminal or a script, next to the Web UI and the [Remote MCP](./mcp.md) endpoint. This
page describes the foundation (#219 of #218): the package, its layers and the conventions every command follows, and
the connection profiles and credentials (#220, [Profiles](#profiles)) and the HTTP client for `/api/cli` (#221,
[Transport](#transport)). The first real commands (#222, #224) are built on them.

The package is not published to a registry yet; build it from the repository (see [Build](#build)).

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

## Requirements

- Node.js **22.12 or later** (`engines.node` of `packages/cli/package.json`). The built file was run with Node.js 22.12,
  24.16 and 26.14 on macOS (arm64), and CI runs it on Linux with Node.js 22.12 (`.github/workflows/static-analysis.yml`,
  job `cli`). Node.js 22 is the oldest release line that still gets security fixes; 20 and older are not supported.
- Any operating system Node.js runs on: the CLI uses only Node.js built-ins. Windows is not tested yet.
- Developing the CLI needs the repository's own toolchain (Node.js 26, pnpm, see [development.md](./development.md)).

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

Commands today: `help [command...]`, `version`, and `login`, `logout`, `init`, `status`, `profile list`,
`profile use <name>` ([Profiles](#profiles)).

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
  another origin removes its old token. The token is **not** checked with the server yet (#222 adds a `GET /api/cli/me`
  check); create it under **Account → API tokens** ([api-cli.md](./api-cli.md)).
- `logout` deletes the profile's token from where it is stored and removes the reference from the profile (the
  profile's origin and project stay). It does not revoke the token: it stays valid on the server until it is revoked
  in the web UI under **Account → API tokens**. A `PROJECTFLARE_TOKEN` in the environment is not touched.
- `status` shows the profile, origin, project and where each comes from, the storage kind and whether a token would
  be sent (`credential.present`), with the reason when not. It never prints the token, and does not contact the
  server. It exits 0 whenever the configuration can be read; a script checks `credential.present` in `--json`.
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
`createHttpClient({ resolveConnection: () => resolveConnection(ports, { profile, project, signal }) })` (#222 wires
the commands). The client sends `Authorization: Bearer <token>` to `origin` only, builds every
URL as `origin + "/api/cli/..."`, and refuses a redirect to any other origin instead of following it.

A new dependency is added only when a later issue needs it, under the rules of [licensing.md](./licensing.md), and
recorded here.
