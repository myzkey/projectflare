/**
 * The CLI as a user installs it (docs/cli.md#install): packs packages/cli into a tarball, installs it with npm into a
 * fresh prefix without the network, runs the installed `projectflare` from there with an empty home, then uninstalls
 * it. Everything happens in a temporary directory that is removed afterwards.
 *
 *   node scripts/cli/pack-smoke.ts                  build (pnpm build:cli), pack, install, run, uninstall
 *   CLI_SKIP_BUILD=1 node scripts/cli/pack-smoke.ts reuse packages/cli/dist from an earlier build
 *
 * The package is `private: true` (it is not published yet, the owner decides), which `npm publish` refuses but
 * `pnpm pack` and `npm install <tarball>` do not mind. The install is `--offline` against an unreachable registry with
 * an empty cache: the package has no runtime dependencies, so if npm needs the network, the package gained one and
 * this fails, saying so. POSIX only (the bin link is `<prefix>/bin/projectflare`); CI runs it on Linux.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const repo = join(import.meta.dirname, "../..");
const manifest = JSON.parse(readFileSync(join(repo, "packages/cli/package.json"), "utf8")) as {
  version: string;
  private?: boolean;
  bin?: Record<string, string>;
  files?: string[];
  engines?: { node?: string };
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
};

function fail(message: string): never {
  console.error(`cli pack smoke test: ${message}`);
  process.exit(1);
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) fail(message);
}

const runtimeDependencies = [manifest.dependencies, manifest.peerDependencies, manifest.optionalDependencies].flatMap(
  (deps) => Object.keys(deps ?? {}),
);
check(runtimeDependencies.length === 0, `the package must have no runtime dependencies: ${runtimeDependencies}`);
check(manifest.bin?.projectflare === "./dist/projectflare.js", "bin.projectflare must be ./dist/projectflare.js");
check(JSON.stringify(manifest.files) === '["dist"]', 'files must be ["dist"]');
check(manifest.engines?.node, "engines.node must be set");
check(manifest.private === true, "the package stays private until the owner decides to publish it");

const work = mkdtempSync(join(tmpdir(), "projectflare-pack-"));
try {
  if (process.env.CLI_SKIP_BUILD !== "1") execFileSync("pnpm", ["build:cli"], { cwd: repo, stdio: "inherit" });
  check(existsSync(join(repo, "packages/cli/dist/projectflare.js")), "packages/cli/dist is not built");

  const packed = join(work, "pack");
  execFileSync("pnpm", ["--filter", "@projectflare/cli", "pack", "--pack-destination", packed], {
    cwd: repo,
    stdio: ["ignore", "ignore", "inherit"],
  });
  const tarball = readdirSync(packed).find((name) => name.endsWith(".tgz"));
  check(tarball, "pnpm pack wrote no tarball");
  const contents = execFileSync("tar", ["tzf", join(packed, tarball)], { encoding: "utf8" })
    .trim()
    .split("\n")
    .sort();
  const expected = ["package/LICENSE", "package/README.md", "package/dist/projectflare.js", "package/package.json"];
  check(JSON.stringify(contents) === JSON.stringify(expected), `the tarball holds ${contents.join(", ")}`);

  // A clean machine: no npm configuration, an empty cache, a registry that cannot be reached, no network.
  const prefix = join(work, "prefix");
  const home = join(work, "home");
  mkdirSync(home);
  writeFileSync(join(work, "npmrc"), "");
  const npmArgs = [
    "--prefix",
    prefix,
    "--offline",
    "--cache",
    join(work, "npm-cache"),
    "--userconfig",
    join(work, "npmrc"),
    "--registry",
    "http://127.0.0.1:9/",
    "--no-audit",
    "--no-fund",
    "--loglevel",
    "error",
  ];
  const install = spawnSync("npm", ["install", "--global", ...npmArgs, join(packed, tarball)], {
    cwd: work,
    encoding: "utf8",
  });
  if (install.status !== 0) {
    fail(
      `npm install of the tarball failed offline. The package must install without the network (no runtime ` +
        `dependencies):\n${install.stderr}`,
    );
  }

  const bin = join(prefix, "bin", "projectflare");
  check(existsSync(bin), `npm did not link ${bin}`);
  // Run through the link npm made, as a shell would; only this Node.js and the system's tools on PATH, and a home and
  // configuration directory of its own.
  const env = {
    PATH: [join(prefix, "bin"), dirname(process.execPath), "/usr/bin", "/bin"].join(":"),
    HOME: home,
    XDG_CONFIG_HOME: join(home, ".config"),
  };
  const projectflare = (...args: string[]) => spawnSync(bin, args, { cwd: home, env, encoding: "utf8" });

  const version = projectflare("--version");
  check(version.status === 0, `projectflare --version exited ${version.status}: ${version.stderr}`);
  check(version.stdout === `projectflare ${manifest.version}\n`, `--version printed ${JSON.stringify(version.stdout)}`);
  const help = projectflare("--help");
  check(help.status === 0 && help.stdout.includes("Commands:"), `--help failed: ${help.stderr}`);
  for (const command of ["login", "status", "project list", "logout"]) {
    check(help.stdout.includes(`  ${command} `), `--help does not list '${command}'`);
  }
  const status = projectflare("status", "--json");
  check(status.status === 0, `status --json exited ${status.status}`);
  check((JSON.parse(status.stdout) as { ok: boolean }).ok, "status --json is not ok");
  const offline = projectflare("project", "list");
  check(offline.status === 3, `project list without a profile exited ${offline.status}, not 3`);

  const uninstall = spawnSync("npm", ["uninstall", "--global", ...npmArgs, "@projectflare/cli"], {
    cwd: work,
    encoding: "utf8",
  });
  check(uninstall.status === 0, `npm uninstall failed: ${uninstall.stderr}`);
  check(!existsSync(bin), "npm uninstall left the bin link");

  console.log(`cli pack smoke test: ${tarball} installed offline, ran and uninstalled (Node.js ${process.version})`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
