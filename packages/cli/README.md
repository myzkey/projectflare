# @projectflare/cli

`projectflare`, ProjectFlare's command-line client. It calls the REST API under `/api/cli/...` with a Bearer API
token, reading the same JSON as the Web UI, and holds nothing of the server. It does not use the Remote MCP endpoint
and needs no AI tool. Not published to a registry yet (`private: true`).

Requires Node.js 22.12 or later, on macOS or Linux (Windows is not tested; see
[docs/cli.md#requirements](../../docs/cli.md#requirements)). No runtime dependencies.

## Install

```sh
pnpm build:cli                                               # from the repository root
node packages/cli/dist/projectflare.js --help                # run in place, or:
pnpm --filter @projectflare/cli pack --pack-destination .    # projectflare-cli-<version>.tgz
npm install --global ./projectflare-cli-0.1.0.tgz            # works offline
```

Uninstall: `projectflare logout` (each profile), `npm uninstall --global @projectflare/cli`, then remove
`~/.config/projectflare`. Revoke the token in the web UI: logout only deletes it from this machine.

## Connect

On the instance, once: a Cloudflare Access application with a **Bypass** policy for the path `/api/cli/` only, and an
API token from **Account → API tokens (Remote MCP)** (read only and limited to your projects unless you need more).

```sh
projectflare login --url https://pm.example.com    # hidden prompt; asks the server who the token is, then stores it
projectflare status --check                        # profile, instance, project, credential, and who the server says you are
projectflare project list                          # ID, KEY, NAME, ORGANIZATION
projectflare project list --json                   # {"ok":true,"data":[{...project}]}
projectflare task list --project <projectId>       # KEY, STATUS, PRIORITY, DUE, TITLE of the open tasks
projectflare task view PRO-12                      # one task with its description
projectflare task create Write the notes --due 2027-01-15   # a write token
projectflare task update PRO-12 --status done      # only the options given change
projectflare comment list PRO-12                   # the latest 20 comments, oldest first
projectflare comment add PRO-12 Looks good         # or pipe the text in
projectflare init --project <projectId>            # .projectflare.json: profile and project, nothing secret
projectflare logout                                # delete the stored token
```

A token the server refuses is not stored (exit 4); when the server cannot be reached, `login` stores it with a
warning. In scripts and CI set `PROJECTFLARE_URL` and `PROJECTFLARE_TOKEN` instead of logging in, add `--json`, and
read the exit code: 0 ok, 2 usage, 3 configuration, 4 token missing, refused or not allowed, 5 server or network
(retry), 6 request refused (not found, conflict, invalid). The token is never printed.

## AI Activity

`projectflare activity` shares Claude Code sessions with a project as AI Activity, with its own recording token and
settings (off until `activity on`): `setup`, `hooks`, `on`, `status`, `preview`, `flush`, `discard`, `off`,
`remove`. See [docs/ai-activity-client.md](../../docs/ai-activity-client.md).

## Code

| Path                | Holds                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `src/bin.ts`        | The composition root (Node.js adapters, the HTTP client), built into `dist/projectflare.js`                              |
| `src/presentation/` | Commands, argument parsing, help, text and JSON output; `server.ts` binds a command to the API client                    |
| `src/application/`  | CLI use cases, error and exit codes, secret redaction, ports, profiles and connection, server data (shapes, paging)      |
| `src/adapters/`     | Node.js: stdout/stderr, terminals, prompts, environment, Ctrl-C, configuration files, credential stores; the HTTP client |

Everything else is in [docs/cli.md](../../docs/cli.md): connecting a self-hosted instance, token handling, profiles
and precedence, credential storage, the JSON envelope, exit codes and troubleshooting, the transport, and
[how to add a command](../../docs/cli.md#adding-a-command). Tests: `test/cli-*.test.ts`, `pnpm test:cli:pack` (the
tarball installed offline) and `pnpm test:e2e:cli` (the built CLI against `wrangler dev` on port 8841).
