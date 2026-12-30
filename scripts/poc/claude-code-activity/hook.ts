/**
 * PoC for issue #223: a Claude Code command hook that records sanitized activity events. Off unless
 * PROJECTFLARE_ACTIVITY_POC=1, and never stops Claude: whatever happens, it exits 0 and prints nothing.
 *
 *   PROJECTFLARE_ACTIVITY_POC=1                 turn it on
 *   PROJECTFLARE_ACTIVITY_POC_DIR=<dir>         where events.jsonl and the sequence counters go (required)
 *   PROJECTFLARE_ACTIVITY_POC_URL=<url>         also POST each event here; only http://127.0.0.1 or localhost
 *
 * Settings: { "hooks": { "<Event>": [{ "hooks": [{ "type": "command", "command": "node <path>/hook.ts" }] }] } }
 */
import { appendFileSync, mkdirSync, readFileSync, rmdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { toActivityEvent } from "./sanitize.ts";

/** The next sequence number of a session. Hooks are separate processes and may run at once: a mkdir lock serializes. */
function nextSequence(dir: string, sessionId: string): number {
  const counter = join(dir, `${sessionId}.seq`);
  const lock = `${counter}.lock`;
  const deadline = Date.now() + 500;
  for (;;) {
    try {
      mkdirSync(lock);
      break;
    } catch {
      if (Date.now() > deadline) return -1;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
    }
  }
  try {
    let current = 0;
    try {
      current = Number(readFileSync(counter, "utf8")) || 0;
    } catch {}
    writeFileSync(counter, String(current + 1));
    return current + 1;
  } finally {
    rmdirSync(lock);
  }
}

function localUrl(value: string | undefined): URL | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" && (url.hostname === "127.0.0.1" || url.hostname === "localhost") ? url : null;
  } catch {
    return null;
  }
}

async function main() {
  if (process.env.PROJECTFLARE_ACTIVITY_POC !== "1") return;
  const dir = process.env.PROJECTFLARE_ACTIVITY_POC_DIR;
  if (!dir) return;
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  const event = toActivityEvent(JSON.parse(Buffer.concat(chunks).toString("utf8")), new Date());
  if (!event) return;
  mkdirSync(dir, { recursive: true });
  const record = { ...event, sequence: nextSequence(dir, event.client_session_id) };
  appendFileSync(join(dir, "events.jsonl"), `${JSON.stringify(record)}\n`);
  const url = localUrl(process.env.PROJECTFLARE_ACTIVITY_POC_URL);
  if (url) {
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(record),
      signal: AbortSignal.timeout(1000),
    }).catch(() => undefined);
  }
}

await main().catch(() => undefined);
process.exitCode = 0;
