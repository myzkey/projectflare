import process from "node:process";
import { createInterface } from "node:readline/promises";
import { CliError } from "../application/errors.ts";
import type { Input, Io, Runtime } from "../application/ports.ts";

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

function cancelled(): CliError {
  return new CliError("cancelled", "Cancelled.");
}

/** Reads a line from the terminal without echoing it: raw mode, so Ctrl-C arrives as a character, not a signal. */
function readHidden(signal: AbortSignal): Promise<string> {
  const stdin = process.stdin;
  return new Promise((resolve, reject) => {
    let value = "";
    const finish = (error?: CliError) => {
      stdin.off("data", onData);
      signal.removeEventListener("abort", onAbort);
      stdin.setRawMode(false);
      stdin.pause();
      process.stderr.write("\n");
      if (error) reject(error);
      else resolve(value);
    };
    const onAbort = () => finish(cancelled());
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n" || char === "\u0004") return finish();
        if (char === "\u0003") return finish(cancelled());
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else if (char >= " ") value += char;
      }
    };
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.on("data", onData);
    signal.addEventListener("abort", onAbort, { once: true });
    stdin.resume();
  });
}

export function nodeInput(): Input {
  return {
    async readStdin(signal) {
      const chunks: Buffer[] = [];
      for await (const chunk of process.stdin) {
        if (signal.aborted) throw cancelled();
        chunks.push(chunk as Buffer);
      }
      return Buffer.concat(chunks).toString("utf8");
    },
    async prompt(question, { hidden, signal }) {
      if (hidden && process.stdin.isTTY) {
        process.stderr.write(question);
        return readHidden(signal);
      }
      // Questions go to stderr: stdout carries results only.
      const lines = createInterface({ input: process.stdin, output: process.stderr, terminal: process.stdin.isTTY });
      // readline takes Ctrl-C from the terminal itself: pass it on, so the signal is aborted as for any other wait.
      lines.on("SIGINT", () => void process.emit("SIGINT", "SIGINT"));
      try {
        return await lines.question(question, { signal });
      } catch (error) {
        if (signal.aborted) throw cancelled();
        throw error;
      } finally {
        lines.close();
      }
    },
  };
}
