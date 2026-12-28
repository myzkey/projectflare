import process from "node:process";
import type { Io, Runtime } from "../application/ports.ts";

export function nodeIo(): Io {
  // `projectflare --help | head -1`: the reader went away, which is not an error of the CLI.
  process.stdout.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EPIPE") process.exit(process.exitCode ?? 0);
    throw error;
  });
  return {
    stdout: (text) => void process.stdout.write(text),
    stderr: (text) => void process.stderr.write(text),
    stdinIsTTY: process.stdin.isTTY === true,
    stdoutIsTTY: process.stdout.isTTY === true,
  };
}

export function nodeRuntime(cliVersion: string): Runtime {
  const { version, platform, arch, env } = process;
  return { cliVersion, nodeVersion: version, platform, arch, env };
}

/**
 * Ctrl-C (SIGINT) aborts the returned signal, which the running command and `run` stop on (exit code 130). A second
 * Ctrl-C exits at once, for a command that does not stop.
 */
export function listenForInterrupt(): { signal: AbortSignal; dispose(): void } {
  const controller = new AbortController();
  const onInterrupt = () => {
    if (controller.signal.aborted) process.exit(130);
    controller.abort();
  };
  process.on("SIGINT", onInterrupt);
  return { signal: controller.signal, dispose: () => void process.off("SIGINT", onInterrupt) };
}
