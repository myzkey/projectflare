# @projectflare/cli

`projectflare`, ProjectFlare's command-line client. It calls the REST API under `/api/cli/...` with a Bearer API
token, reading the same JSON as the Web UI, and holds nothing of the server. Not published to a registry yet.

Requires Node.js 22.12 or later.

```sh
pnpm build:cli                                # from the repository root
node packages/cli/dist/projectflare.js --help
node packages/cli/dist/projectflare.js --version --json
```

| Path                | Holds                                                        |
| ------------------- | ------------------------------------------------------------ |
| `src/bin.ts`        | The composition root, built into `dist/projectflare.js`      |
| `src/presentation/` | Commands, argument parsing, help, text and JSON output       |
| `src/application/`  | CLI use cases, error and exit codes, secret redaction, ports |
| `src/adapters/`     | Node.js: stdout/stderr, terminals, environment, Ctrl-C       |

Responsibilities, supported Node.js versions, the build, the JSON envelope, exit codes and the other conventions every
command follows are in [docs/cli.md](../../docs/cli.md). Tests: `test/cli-conventions.test.ts` and
`test/cli-package.test.ts` (which builds the bin and runs it).
