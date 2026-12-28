#!/usr/bin/env node
// The composition root: the Node.js adapters, given to `run`. Built into dist/projectflare.js (vite.cli.config.ts).
import { listenForInterrupt, nodeIo, nodeRuntime } from "./adapters/node-process.ts";
import { run } from "./presentation/run.ts";

// Replaced with the version of packages/cli/package.json by the build; unbuilt (`node packages/cli/src/bin.ts`) the
// CLI reports a development version.
declare const __PROJECTFLARE_CLI_VERSION__: string | undefined;
const cliVersion = typeof __PROJECTFLARE_CLI_VERSION__ === "string" ? __PROJECTFLARE_CLI_VERSION__ : "0.0.0-dev";

const interrupt = listenForInterrupt();
process.exitCode = await run(process.argv.slice(2), {
  ports: { io: nodeIo(), runtime: nodeRuntime(cliVersion) },
  signal: interrupt.signal,
});
interrupt.dispose();
