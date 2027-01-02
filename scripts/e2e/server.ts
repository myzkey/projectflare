/**
 * Starts the Worker for the end-to-end tests (Playwright's webServer, see playwright.config.ts) on a fresh local
 * state of its own, so the tests never see or change the database of `pnpm dev`:
 *   1. builds the React app once,
 *   2. deletes .wrangler/e2e-<port>, applies the D1 migrations there and loads the demo data,
 *   3. runs `wrangler dev` on 127.0.0.1:<port> with AUTH_MODE=development (you are local@example.com; a request with
 *      the header CF-Access-Authenticated-User-Email is that person, see e2e/support/people.ts), from a copy
 *      of wrangler.toml without the rate limit: every test is the same user, and parallel tests go past 600
 *      requests a minute.
 *
 * E2E_PORT (default 8788) picks the port, and with it the state directory, so several worktrees, agents or a
 * running `pnpm dev` (8787) do not collide. E2E_SKIP_BUILD=1 reuses dist/ from an earlier build. E2E_SEED=0 leaves
 * the demo data out: the database as a new installation has it, from the migrations alone. E2E_PREPARED=1 skips
 * step 2: the state directory (or the PostgreSQL database) is the caller's, migrated and filled already.
 *
 * E2E_DATABASE=postgres runs the same on PostgreSQL instead of D1 (scripts/e2e/postgres.ts): step 2 drops and creates
 * the database pf_e2e_<port> on the server at E2E_POSTGRES_URL, applies migrations-postgres/ and loads the demo data
 * there, and the Worker reaches it through a HYPERDRIVE binding with that local connection string, without DB.
 */
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { migratePostgres } from "../db/migrate-postgres.ts";
import { e2ePostgres, e2ePostgresUrl, recreateE2ePostgres } from "./postgres.ts";

const port = process.env.E2E_PORT ?? "8788";
const state = `.wrangler/e2e-${port}`;
const env: NodeJS.ProcessEnv = { ...process.env, WRANGLER_SEND_METRICS: "false" };
// Next to wrangler.toml, so its relative paths (main, assets, migrations) still hold. Ignored by git.
const config = `wrangler.e2e-${port}.toml`;

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { stdio: "inherit", env });
  if (result.status !== 0) {
    console.error(`e2e server: \`${command} ${args.join(" ")}\` failed`);
    process.exit(result.status ?? 1);
  }
}

if (process.env.E2E_SKIP_BUILD !== "1") run("pnpm", ["build"]);
// E2E_PREPARED=1: the caller made the state or the database itself (scripts/upgrade/check.ts); it is used as it is.
const prepared = process.env.E2E_PREPARED === "1";
if (!prepared) rmSync(state, { recursive: true, force: true });
if (prepared) {
  if (e2ePostgres) env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE = e2ePostgresUrl(port);
} else if (e2ePostgres) {
  const url = await recreateE2ePostgres(port);
  await migratePostgres(url, () => {});
  // What the seed script loads, and what wrangler gives the Worker as env.HYPERDRIVE.connectionString.
  env.PROJECTFLARE_POSTGRES_URL = url;
  env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE = url;
  if (process.env.E2E_SEED !== "0") run("node", ["scripts/seed/run.ts", "--postgres"]);
} else {
  run("pnpm", ["exec", "wrangler", "d1", "migrations", "apply", "projectflare", "--local", `--persist-to=${state}`]);
  if (process.env.E2E_SEED !== "0") run("node", ["scripts/seed/run.ts", `--persist-to=${state}`]);
}

/** wrangler.toml without its [[<name>]] tables (each up to the next table that is not one of its own). */
function withoutTables(toml: string, name: string) {
  const own = new RegExp(String.raw`^\s*\[\[${name}\]\]|^\s*\[${name}\.`);
  let skipping = false;
  return toml
    .split("\n")
    .filter((line) => {
      if (/^\s*\[/.test(line)) skipping = own.test(line);
      return !skipping;
    })
    .join("\n");
}
let toml = withoutTables(readFileSync("wrangler.toml", "utf8"), "ratelimits");
// On PostgreSQL: Hyperdrive in place of D1, as a deploy binds it (scripts/cloudflare/lib.ts). The id is not used
// locally; the connection string comes from the environment, above.
if (e2ePostgres) {
  toml = `${withoutTables(toml, "d1_databases")}\n[[hyperdrive]]\nbinding = "HYPERDRIVE"\nid = "${"0".repeat(32)}"\n`;
}
writeFileSync(config, toml);

const worker = spawn(
  "pnpm",
  [
    "exec",
    "wrangler",
    "dev",
    `--config=${config}`,
    "--var",
    "AUTH_MODE:development",
    // A request may act as another person with the header Access would add (CF-Access-Authenticated-User-Email);
    // without it, you are still local@example.com.
    "--var",
    "ACCESS_TRUST_HEADERS:true",
    // The cron's daily check for a release would ask GitHub when a spec runs the cron: no test depends on it.
    "--var",
    "UPDATE_CHECK:off",
    ...(e2ePostgres ? ["--var", "DATABASE_DRIVER:postgres"] : []),
    "--ip",
    "127.0.0.1",
    "--port",
    port,
    `--persist-to=${state}`,
    "--show-interactive-dev-session=false",
  ],
  { stdio: "inherit", env },
);
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => worker.kill(signal));
worker.on("exit", (code) => {
  rmSync(config, { force: true });
  process.exit(code ?? 0);
});
