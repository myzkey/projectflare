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

// What presentation may take from the database side: nothing to compose use cases with (their ports come from the
// composition root, infrastructure/adapters.ts, which picks the SQL or the demo's adapters), never Kysely, SQL
// helpers, the schema's row types or a repository's query functions; a type a repository exports for its own
// payloads only. Error translation (constraint-errors.ts), the per-request connection (`withDatabase`) and the
// schema's status (health, diagnostics) are edge work. Whether a database is bound is never asked (`hasDatabase`).
const databaseRoot = join(repo, "packages/cloudflare/src/infrastructure/database");
const allowedFrom: Record<string, (name: string) => boolean> = {
  "database.ts": (symbol) => symbol === "withDatabase",
  "constraint-errors.ts": () => true,
  "schema-status.ts": (symbol) => symbol === "createSchemaStatus",
};
function presentationDatabaseImports(file: string) {
  const text = readFileSync(file, "utf8");
  const statements = [...text.matchAll(/(?:^|[\n;])\s*import\s+(type\s+)?([^;]*?)\s+from\s+"([^"]+)"/g)];
  return statements.flatMap(([, typeOnly, clause, target]) => {
    if (target === "kysely" || target.startsWith("kysely/")) return [`${target}`];
    const resolved = resolveImport(file, target);
    if (!resolved || !resolved.startsWith(`${databaseRoot}/`)) return [];
    const module = relative(databaseRoot, resolved);
    const specifiers = (clause.match(/\{([^}]*)\}/)?.[1] ?? "")
      .split(",")
      .map((name) => name.trim())
      .filter(Boolean);
    const isType = (name: string) => Boolean(typeOnly) || name.startsWith("type ");
    const names = specifiers.filter((name) => !isType(name)).map((name) => name.split(/\s+as\s+/)[0]);
    if (/^[\w$]+\s*(,|$)|\*\s+as/.test(clause.trim())) names.push("<default or namespace>");
    // A type a repository exports for its own payloads is no query; the database's own types (rows, Kysely) are.
    const types = module.startsWith("repositories/") ? [] : specifiers.filter(isType);
    const allowed = module.startsWith("repositories/") ? () => false : (allowedFrom[module] ?? (() => false));
    return [...names.filter((symbol) => !allowed(symbol)), ...types].map((symbol) => `${module}: ${symbol}`);
  });
}

describe("presentation and the database", () => {
  const presentation = sources.filter((file) => file.includes("packages/cloudflare/src/presentation/"));

  it.each(presentation.map((file) => [name(file), file]))(
    "%s reaches the database only through the composition root",
    (_name, file) => {
      expect(presentationDatabaseImports(file)).toEqual([]);
    },
  );
});

// The demo (no database) is the composition root's choice of adapters: nothing else asks whether a database is bound.
// The schema's status reports it (health), and managed mode, which provisions its database, refuses to run without.
const asksForDatabase = new Set([
  "packages/cloudflare/src/infrastructure/adapters.ts",
  "packages/cloudflare/src/infrastructure/database/schema-status.ts",
  "packages/cloudflare/src/infrastructure/cloudflare/identity/managed-user.ts",
]);

describe("the demo's adapters", () => {
  it("are chosen in the composition root only", () => {
    const askers = sources
      .filter((file) => !file.endsWith("infrastructure/database/database.ts"))
      .filter((file) => /\bhasDatabase\b/.test(readFileSync(file, "utf8")))
      .map(name)
      .filter((file) => !asksForDatabase.has(file));
    expect(askers).toEqual([]);
  });
});
