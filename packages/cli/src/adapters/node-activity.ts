import { mkdir, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import type { ActivityAnswer, ActivityFiles, ActivityPorts, ActivityTransport } from "../application/ports.ts";
import { writePrivateFile } from "./node-config.ts";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function readIfExists(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

/**
 * AI Activity's files in the user configuration directory: `activity.json`, `activity-state.json`, and a lock
 * directory (`activity-state.lock`, made with mkdir, which only one process can do). A lock older than 30 seconds is
 * a process that died holding it, and is taken over.
 */
export function nodeActivityFiles(configDir: string): ActivityFiles {
  const settingsPath = join(configDir, "activity.json");
  const statePath = join(configDir, "activity-state.json");
  const lockPath = join(configDir, "activity-state.lock");
  async function lock(waitMs: number) {
    await mkdir(configDir, { recursive: true, mode: 0o700 });
    const until = Date.now() + waitMs;
    for (;;) {
      try {
        await mkdir(lockPath);
        return;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        const held = await stat(lockPath).catch(() => null);
        if (held && Date.now() - held.mtimeMs > 30_000) await rm(lockPath, { recursive: true, force: true });
        else if (Date.now() >= until) throw new Error("activity state is locked");
        else await sleep(25);
      }
    }
  }
  return {
    settingsPath,
    readSettings: () => readIfExists(settingsPath),
    writeSettings: (text) => writePrivateFile(settingsPath, text),
    removeSettings: () => rm(settingsPath, { force: true }),
    async withState(change, waitMs) {
      await lock(waitMs);
      try {
        const { text, result } = await change(await readIfExists(statePath));
        if (text === undefined) await rm(statePath, { force: true });
        else await writePrivateFile(statePath, text);
        return result;
      } finally {
        await rm(lockPath, { recursive: true, force: true });
      }
    },
  };
}

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/**
 * Remote MCP over HTTP: one JSON-RPC request to `<origin>/mcp` with the recording token as `Authorization: Bearer`,
 * to that origin only (redirects are refused, never followed). A tool's own error (`isError`) is the server's
 * answer; the network, a timeout, 429 and 5xx may pass and are marked `retry`.
 */
export function mcpActivityTransport(options: { userAgent: string; fetch?: Fetch }): ActivityTransport {
  const fetchImpl: Fetch = options.fetch ?? ((input, init) => fetch(input, init));
  return {
    async call({ origin, token, method, params }, { signal, timeoutMs }): Promise<ActivityAnswer> {
      const timeout = AbortSignal.timeout(timeoutMs);
      let response: Response;
      try {
        response = await fetchImpl(`${origin}/mcp`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
            accept: "application/json",
            "user-agent": options.userAgent,
          },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          redirect: "manual",
          signal: AbortSignal.any([signal, timeout]),
        });
      } catch {
        return { ok: false, retry: true, code: timeout.aborted ? "timeout" : "network_error" };
      }
      const { status } = response;
      if (response.type === "opaqueredirect" || (status >= 300 && status < 400)) {
        return { ok: false, retry: false, code: "redirect_refused", status };
      }
      const body = (await response.json().catch(() => null)) as {
        result?: { isError?: boolean; structuredContent?: { error?: { code?: unknown; status?: unknown } } };
        error?: { message?: unknown };
      } | null;
      if (status === 429 || status >= 500)
        return { ok: false, retry: true, code: status === 429 ? "rate_limited" : "server_error", status };
      if (!body || status >= 400 || body.error) {
        const code = typeof body?.error?.message === "string" ? body.error.message.slice(0, 64) : `http_${status}`;
        return { ok: false, retry: false, code, status };
      }
      const failure = body.result?.isError ? body.result.structuredContent?.error : undefined;
      if (failure) {
        const code = typeof failure.code === "string" ? failure.code.slice(0, 64) : "tool_error";
        const toolStatus = typeof failure.status === "number" ? failure.status : undefined;
        const retry = toolStatus === 429 || (toolStatus !== undefined && toolStatus >= 500);
        return { ok: false, retry, code, ...(toolStatus ? { status: toolStatus } : {}) };
      }
      return { ok: true, data: body.result?.structuredContent ?? body.result ?? null };
    },
  };
}

export function nodeActivityPorts(options: { configDir: string; userAgent: string }): ActivityPorts {
  return {
    files: nodeActivityFiles(options.configDir),
    transport: mcpActivityTransport({ userAgent: options.userAgent }),
    now: () => new Date(),
  };
}
