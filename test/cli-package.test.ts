import { execFile } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { promisify } from "node:util";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// The CLI package as it ships (docs/cli.md#build): one file that runs with `node` alone, outside the repository, and
// that holds nothing of the server or the app; and the other way round, nothing of the app imports the CLI.
const repo = join(import.meta.dirname, "..");
const cli = join(repo, "packages/cli");
const { version } = JSON.parse(readFileSync(join(cli, "package.json"), "utf8")) as { version: string };
const run = promisify(execFile);

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules" || entry.name === "dist") return [];
    return entry.isDirectory()
      ? files(join(dir, entry.name))
      : /\.(ts|tsx|js|mjs)$/.test(entry.name)
        ? [join(dir, entry.name)]
        : [];
  });
}

function importsOf(text: string): string[] {
  return [...text.matchAll(/(?:^|\n)\s*(?:import|export)[^;]*?from\s+"([^"]+)"|import\(\s*"([^"]+)"/g)].map(
    (match) => (match[1] ?? match[2]) as string,
  );
}

describe("cli: built bin", () => {
  let dir: string;
  let bin: string;

  beforeAll(async () => {
    // Built outside the repository, so it can only run if it needs nothing next to it.
    dir = mkdtempSync(join(tmpdir(), "projectflare-cli-"));
    bin = join(dir, "projectflare.js");
    await build({ configFile: join(repo, "vite.cli.config.ts"), build: { outDir: dir }, logLevel: "silent" });
  }, 60_000);
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const node = (...args: string[]) => run(process.execPath, [bin, ...args], { cwd: dir, env: { PATH: "" } });

  it("is one executable ESM file", () => {
    expect(readdirSync(dir)).toEqual(["projectflare.js"]);
    expect(readFileSync(bin, "utf8").startsWith("#!/usr/bin/env node\n")).toBe(true);
    expect(statSync(bin).mode & 0o111).not.toBe(0);
  });

  it("imports Node.js built-ins only, and nothing of the server or the app", () => {
    const text = readFileSync(bin, "utf8");
    expect(importsOf(text).filter((target) => !target.startsWith("node:"))).toEqual([]);
    expect(text).not.toMatch(
      /@projectflare\/|packages\/(core|cloudflare|admin|ui|plugins|plugin-api)|cloudflare:|kysely/,
    );
  });

  it("prints its version", async () => {
    expect(await node("--version")).toEqual({ stdout: `projectflare ${version}\n`, stderr: "" });
    const json = JSON.parse((await node("version", "--json")).stdout);
    expect(json).toEqual({
      ok: true,
      data: { name: "projectflare", version, node: process.version, platform: `${process.platform}-${process.arch}` },
    });
  });

  it("prints its help", async () => {
    const { stdout, stderr } = await node("--help");
    expect(stderr).toBe("");
    expect(stdout).toContain(`projectflare ${version}: the ProjectFlare command-line client`);
    expect(stdout).toContain("Commands:");
  });

  it("exits 2 on an unknown command, on stderr", async () => {
    const failure = await node("nope").then(
      () => null,
      (error: { code: number; stdout: string; stderr: string }) => error,
    );
    expect(failure).toMatchObject({ code: 2, stdout: "", stderr: expect.stringContaining("Unknown command 'nope'.") });
  });
});

describe("cli: boundaries", () => {
  it("imports only its own modules and Node.js built-ins", () => {
    const outside = files(join(cli, "src")).flatMap((file) =>
      importsOf(readFileSync(file, "utf8"))
        .filter((target) => !target.startsWith("./") && !target.startsWith("../") && !target.startsWith("node:"))
        .map((target) => `${relative(repo, file)}: ${target}`),
    );
    expect(outside).toEqual([]);
    // And no relative import climbs out of the package.
    for (const file of files(join(cli, "src"))) {
      for (const target of importsOf(readFileSync(file, "utf8")).filter((t) => t.startsWith("."))) {
        expect(relative(cli, join(file, "..", target)).startsWith("..")).toBe(false);
      }
    }
  });

  it("is not imported by the app, the Worker or another package", () => {
    const sources = ["apps", "packages"].flatMap((dir) => files(join(repo, dir)));
    expect(sources.length).toBeGreaterThan(100);
    const importers = sources
      .filter((file) => !file.startsWith(`${cli}/`))
      .filter((file) =>
        importsOf(readFileSync(file, "utf8")).some(
          (target) =>
            target.startsWith("@projectflare/cli") ||
            (target.startsWith(".") && join(file, "..", target).startsWith(`${cli}/`)),
        ),
      )
      .map((file) => relative(repo, file));
    expect(importers).toEqual([]);
  });
});
