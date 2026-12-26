import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// The backend's module graph at run time: relative imports and `@projectflare/core/...`, as the sources write them.
// Type-only imports are left out: they are erased and cannot make a cycle when the Worker loads.
const repo = join(import.meta.dirname, "..");
const roots = ["packages/core/src", "packages/cloudflare/src"].map((dir) => join(repo, dir));

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : entry.name.endsWith(".ts") ? [join(dir, entry.name)] : [],
  );
}

function resolveImport(from: string, target: string): string | null {
  const base = target.startsWith("@projectflare/core/")
    ? join(repo, "packages/core/src", target.slice("@projectflare/core/".length))
    : target.startsWith(".")
      ? resolve(dirname(from), target)
      : null;
  if (!base) return null;
  for (const candidate of [`${base}.ts`, join(base, "index.ts"), base]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

const sources = roots.flatMap(files);
const imports = new Map(
  sources.map((file) => {
    const text = readFileSync(file, "utf8");
    const targets = [
      ...text.matchAll(/(?:^|\n)\s*(?:import|export)(?!\s+type\b)[^;]*?from\s+"([^"]+)"|import\(\s*"([^"]+)"/g),
    ]
      .map((match) => match[1] ?? match[2])
      .map((target) => resolveImport(file, target))
      .filter((target): target is string => target !== null);
    return [file, targets] as const;
  }),
);
const name = (file: string) => relative(repo, file);

describe("backend imports", () => {
  it("have no cycles", () => {
    const cycles: string[] = [];
    const state = new Map<string, "open" | "done">();
    const stack: string[] = [];
    const visit = (file: string) => {
      state.set(file, "open");
      stack.push(file);
      for (const target of imports.get(file) ?? []) {
        if (state.get(target) === "open")
          cycles.push([...stack.slice(stack.indexOf(target)), target].map(name).join(" -> "));
        else if (!state.has(target)) visit(target);
      }
      stack.pop();
      state.set(file, "done");
    };
    for (const file of sources) if (!state.has(file)) visit(file);
    expect(cycles).toEqual([]);
  });

  it("load their own modules statically (a dynamic import hides a dependency)", () => {
    // A package loaded on demand (the PostgreSQL driver) is not one of them.
    const dynamic = sources
      .filter((file) => /\bimport\(\s*["'](\.|@projectflare\/)/.test(readFileSync(file, "utf8")))
      .map(name);
    expect(dynamic).toEqual([]);
  });

  it("keep core free of the Worker and of the presentation layer", () => {
    const core = sources.filter((file) => file.includes("packages/core/src/"));
    const outside = core.flatMap((file) =>
      (imports.get(file) ?? [])
        .filter((target) => !target.includes("packages/core/src/"))
        .map((target) => `${name(file)} -> ${name(target)}`),
    );
    expect(outside).toEqual([]);
  });

  it("keep MCP and automations off the HTTP routes", () => {
    const callers = sources.filter((file) => /presentation\/(mcp|automation)\//.test(file));
    const intoHttp = callers.flatMap((file) =>
      (imports.get(file) ?? [])
        .filter((target) => /presentation\/http\/(actions|worker|[a-z-]+-routes)\.ts$/.test(target))
        .map((target) => `${name(file)} -> ${name(target)}`),
    );
    expect(intoHttp).toEqual([]);
  });
});
