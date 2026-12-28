# @projectflare/cli

`projectflare`, ProjectFlare's command-line client. It calls the REST API under `/api/cli/...` with a Bearer API
token, reading the same JSON as the Web UI, and holds nothing of the server. Not published to a registry yet.

Requires Node.js 22.12 or later.

```sh
pnpm build:cli                                # from the repository root
node packages/cli/dist/projectflare.js --help
node packages/cli/dist/projectflare.js --version --json
```

| Path                | Holds                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `src/bin.ts`        | The composition root, built into `dist/projectflare.js`                                                                  |
| `src/presentation/` | Commands, argument parsing, help, text and JSON output                                                                   |
| `src/application/`  | CLI use cases, error and exit codes, secret redaction, ports, profiles and connection, server data (shapes, paging)      |
| `src/adapters/`     | Node.js: stdout/stderr, terminals, prompts, environment, Ctrl-C, configuration files, credential stores; the HTTP client |

```sh
projectflare login --url https://pm.example.com    # asks for an API token (hidden); stored in the OS credential store
projectflare status                                # profile, instance, project, credential (never the token)
projectflare profile list                          # profiles of this machine
projectflare init --project <projectId>            # .projectflare.json: profile and project, nothing secret
projectflare logout                                # delete the stored token (revoke it in the web UI)
```

In CI, set `PROJECTFLARE_URL` and `PROJECTFLARE_TOKEN` instead of logging in. Profiles, precedence, credential storage
and the risk of `--insecure-storage file` are in [docs/cli.md#profiles](../../docs/cli.md#profiles).

Requests go to `<origin>/api/cli/...` over Node.js's `fetch` with `Authorization: Bearer <token>`. Redirects are
refused (the token never leaves the origin), each attempt times out after 30 s, only GET is retried (network
failures, 429, 503), and errors become exit codes: 3 configuration, 4 no usable credential or token refused or not
allowed, 5 server or network, 6 request refused (not found, conflict, invalid).

Responsibilities, supported Node.js versions, the build, the JSON envelope, exit codes, the transport, retries, paging
and the other conventions every command follows are in [docs/cli.md](../../docs/cli.md). Tests:
`test/cli-conventions.test.ts`, `test/cli-profiles.test.ts`, `test/cli-package.test.ts` (which builds the bin and runs
it) and `test/cli-http-client.test.ts` (the HTTP client, against a mock server and the Worker).
