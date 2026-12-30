#!/usr/bin/env node
// The composition root: the Node.js adapters, given to `run`. Built into dist/projectflare.js (vite.cli.config.ts).
import { homedir } from "node:os";
import { createHttpClient } from "./adapters/http-client.ts";
import { nodeActivityPorts } from "./adapters/node-activity.ts";
import { nodeConfigFiles, userConfigDir } from "./adapters/node-config.ts";
import { listenForInterrupt, nodeInput, nodeIo, nodeRuntime } from "./adapters/node-process.ts";
import { nodeSecretStores } from "./adapters/secret-stores.ts";
import { run } from "./presentation/run.ts";

// Replaced with the version of packages/cli/package.json by the build; unbuilt (`node packages/cli/src/bin.ts`) the
// CLI reports a development version.
declare const __PROJECTFLARE_CLI_VERSION__: string | undefined;
const cliVersion = typeof __PROJECTFLARE_CLI_VERSION__ === "string" ? __PROJECTFLARE_CLI_VERSION__ : "0.0.0-dev";

const interrupt = listenForInterrupt();
const runtime = nodeRuntime(cliVersion);
const configDir = userConfigDir(runtime.env, runtime.platform, homedir());
process.exitCode = await run(process.argv.slice(2), {
  ports: {
    io: nodeIo(),
    runtime,
    input: nodeInput(),
    config: nodeConfigFiles({ configDir, cwd: process.cwd() }),
    secrets: nodeSecretStores({ platform: runtime.platform, configDir, env: runtime.env }),
    activity: nodeActivityPorts({ configDir, userAgent: `projectflare-cli/${cliVersion}` }),
  },
  signal: interrupt.signal,
  createApiClient: (resolveConnection) =>
    createHttpClient({ resolveConnection, userAgent: `projectflare-cli/${cliVersion}` }),
});
interrupt.dispose();
