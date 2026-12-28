# @projectflare/cli

`projectflare`, ProjectFlare's command-line client. It calls the REST API under `/api/cli/...` with a Bearer API
token, reading the same JSON as the Web UI, and holds nothing of the server. Not published to a registry yet.

Requires Node.js 22.12 or later.

```sh
pnpm build:cli                                # from the repository root
node packages/cli/dist/projectflare.js --help
node packages/cli/dist/projectflare.js --version --json
```

| Path                | Holds                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------ |
| `src/bin.ts`        | The composition root, built into `dist/projectflare.js`                                    |
| `src/presentation/` | Commands, argument parsing, help, text and JSON output                                     |
| `src/application/`  | CLI use cases, error and exit codes, secret redaction, ports, server data (shapes, paging) |
| `src/adapters/`     | Node.js: stdout/stderr, terminals, environment, Ctrl-C; the HTTP client for `/api/cli`     |

Requests go to `<origin>/api/cli/...` over Node.js's `fetch` with `Authorization: Bearer <token>`. Redirects are
refused (the token never leaves the origin), each attempt times out after 30 s, only GET is retried (network
failures, 429, 503), and the server's errors become exit codes: 3 configuration, 4 token refused or not allowed, 5
server or network, 6 request refused (not found, conflict, invalid).

Responsibilities, supported Node.js versions, the build, the JSON envelope, exit codes, the transport, retries, paging
and the other conventions every command follows are in [docs/cli.md](../../docs/cli.md). Tests:
`test/cli-conventions.test.ts`, `test/cli-package.test.ts` (which builds the bin and runs it) and
`test/cli-http-client.test.ts` (the HTTP client, against a mock server and the Worker).
