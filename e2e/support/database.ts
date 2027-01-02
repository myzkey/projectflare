import { spawnSync } from "node:child_process";

/**
 * Runs one SQL statement on the local D1 database of the e2e server (scripts/e2e/server.ts keeps it in
 * .wrangler/e2e-<port>), while the server runs. Only for what no request can arrange: time that has passed.
 */
function localSql(baseURL: string, statement: string) {
  const result = spawnSync(
    "pnpm",
    [
      "exec",
      "wrangler",
      "d1",
      "execute",
      "projectflare",
      "--local",
      `--persist-to=.wrangler/e2e-${new URL(baseURL).port}`,
      `--command=${statement}`,
    ],
    { encoding: "utf8", env: { ...process.env, WRANGLER_SEND_METRICS: "false" } },
  );
  if (result.status !== 0) throw new Error(`wrangler d1 execute failed: ${result.stderr || result.stdout}`);
}

/**
 * Makes a recurrence due, as if its day had come: its next run becomes the latest 06:00 UTC that has passed (a new
 * recurrence's first run is always ahead). Gives that occurrence's date. For a daily recurrence in UTC that started
 * before that day.
 */
export function makeRecurrenceDue(baseURL: string, recurrenceId: string) {
  if (!/^[0-9a-f-]{36}$/.test(recurrenceId)) throw new Error(`Not a recurrence id: ${recurrenceId}`);
  const occurrence = new Date(Date.now() - 6 * 3_600_000).toISOString().slice(0, 10);
  localSql(
    baseURL,
    `UPDATE task_recurrences SET next_run_at = '${occurrence}T06:00:00.000Z' WHERE id = '${recurrenceId}'`,
  );
  return occurrence;
}
