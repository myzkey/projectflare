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

  it("keep MCP and the background jobs off the HTTP routes", () => {
    const callers = sources.filter((file) => /presentation\/(mcp|jobs)\//.test(file));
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

// Core is the domain and its use cases, for the Worker and the browser alike: it imports nothing from outside
// packages/core/src, not even a type (no package, no Node.js module, no Workers type, no schema or row type), and its
// domain imports nothing from the ports or the application above it. Every import counts: value or type, static,
// dynamic or for its side effects.
const coreRoot = join(repo, "packages/core/src");
const coreSources = sources.filter((file) => file.startsWith(`${coreRoot}/`));

/** Every module a text names: `import` / `export ... from` (types included), `import "..."` and `import("...")`. */
function importsIn(text: string): string[] {
  return [
    ...text.matchAll(
      /(?:^|[\n;])\s*(?:(?:import|export)\b[^;]*?\bfrom\s*"([^"]+)"|import\s*"([^"]+)")|\bimport\(\s*"([^"]+)"/g,
    ),
  ].map((match) => (match[1] ?? match[2] ?? match[3]) as string);
}
const allImports = (file: string) => importsIn(readFileSync(file, "utf8"));

/** The imports of the files that resolve outside `root`, as `file -> target`; a package never resolves. */
function importsOutside(files: string[], root: string): string[] {
  return files.flatMap((file) =>
    allImports(file)
      .filter((target) => !resolveImport(file, target)?.startsWith(`${root}/`))
      .map((target) => `${name(file)} -> ${target}`),
  );
}

// Web APIs core must not lean on: the transport is presentation's, the page is the browser's. The Workers' own
// globals (D1, R2, KV, queues, `ExecutionContext`, `caches.default`, ...) and Node.js's are not even declared for
// core: packages/core/tsconfig.json typechecks it with the standard library and the DOM's types only.
const forbiddenGlobals = [
  "Request",
  "Response",
  "Headers",
  "fetch",
  "FormData",
  "WebSocket",
  "window",
  "document",
  "localStorage",
  "sessionStorage",
  "navigator",
  "location",
];

/** The forbidden globals a file's code names, outside comments, strings, property accesses and object keys. */
function globalsUsed(text: string): string[] {
  const code = codeOnly(text);
  const pattern = new RegExp(`(?<![\\w$.])(${forbiddenGlobals.join("|")})(?![\\w$])(?!\\s*\\??:)`, "g");
  return [...new Set([...code.matchAll(pattern)].map((match) => match[1] as string))];
}

describe("core", () => {
  it("imports nothing from outside core, not even a type or a package", () => {
    expect(coreSources.length).toBeGreaterThan(100);
    expect(importsOutside(coreSources, coreRoot)).toEqual([]);
  });

  it("keeps the domain below the ports and the application", () => {
    const domain = join(coreRoot, "domain");
    const domainFiles = coreSources.filter((file) => file.startsWith(`${domain}/`));
    expect(importsOutside(domainFiles, domain)).toEqual([]);
  });

  it("uses no transport or browser global", () => {
    const used = coreSources.flatMap((file) =>
      globalsUsed(readFileSync(file, "utf8")).map((global) => `${name(file)}: ${global}`),
    );
    expect(used).toEqual([]);
  });

  it("is typechecked without the Workers' or Node.js's types", () => {
    const config = JSON.parse(readFileSync(join(repo, "packages/core/tsconfig.json"), "utf8"));
    expect(config.compilerOptions.types).toEqual([]);
    expect(config.compilerOptions.lib).toEqual(["ES2022", "DOM"]);
    const scripts = JSON.parse(readFileSync(join(repo, "package.json"), "utf8")).scripts;
    expect(scripts.typecheck).toContain("tsc --noEmit -p packages/core/tsconfig.json");
  });

  it("finds every kind of import and the globals in code only", () => {
    const sample = `import type { A } from "kysely";\nexport { b } from "./b";\nimport "./c";\nconst s = "an import ";\nconst d = await import("./d");\nimport {\n  e,\n} from "node:fs";`;
    expect(importsIn(sample)).toEqual(["kysely", "./b", "./c", "./d", "node:fs"]);
    expect(
      globalsUsed(`// fetch it\nconst a = "Response";\nconst b = { fetch: 1, document: 2 };\nb.window;\nfetch(url);`),
    ).toEqual(["fetch"]);
  });
});

const infrastructureRoot = join(repo, "packages/cloudflare/src/infrastructure");
const presentationRoot = join(repo, "packages/cloudflare/src/presentation");

describe("infrastructure", () => {
  it("imports nothing from presentation, not even a type", () => {
    const upward = sources
      .filter((file) => file.startsWith(`${infrastructureRoot}/`))
      .flatMap((file) =>
        allImports(file)
          .filter((target) => resolveImport(file, target)?.startsWith(`${presentationRoot}/`))
          .map((target) => `${name(file)} -> ${target}`),
      );
    expect(upward).toEqual([]);
  });
});

/** Removes comments and the text of string literals, so that only code is left to read. */
function codeOnly(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "")
    .replace(/"(?:\\.|[^"\\\n])*"/g, '""')
    .replace(/'(?:\\.|[^'\\\n])*'/g, "''")
    .replace(/`(?:\\.|[^`\\])*`/g, "``");
}

/** Every field declared in a type (alias or interface) of the file, as `Type.field`, nested object types included. */
function declaredFields(text: string): string[] {
  const code = codeOnly(text);
  const found: string[] = [];
  for (const declaration of code.matchAll(/(?:^|\n)\s*(?:export\s+)?(?:type|interface)\s+(\w+)[^={]*[={]/g)) {
    const start = (declaration.index ?? 0) + declaration[0].length;
    let depth = code[start - 1] === "=" ? 0 : 1;
    let end = start;
    for (; end < code.length; end++) {
      const char = code[end] as string;
      if ("{(<[".includes(char)) depth++;
      else if ("})>]".includes(char)) depth--;
      else if (char === ";" && depth === 0) break;
      if (depth < 0) break;
    }
    for (const field of code.slice(start, end).matchAll(/(?:^|[{;,(\n])\s*(?:readonly\s+)?([A-Za-z]\w*)\??\s*:/g)) {
      found.push(`${declaration[1]}.${field[1]}`);
    }
  }
  return found;
}

// What core still names after columns or another system's format: each with the reason it stays for now. A new
// snake_case field in a core type fails this test; one listed here may go.
const snakeCaseFieldsAllowed: Record<string, string[]> = {
  // GitHub's own webhook payload: the format GitHub sends.
  "packages/core/src/domain/github.ts": [
    "GitHubWebhookPayload.full_name",
    "GitHubWebhookPayload.html_url",
    "GitHubWebhookPayload.updated_at",
    "GitHubWebhookPayload.pull_request",
    "GitHubWebhookPayload.author_association",
  ],
  // Updating the installation (system updates and deployments): not converted yet.
  "packages/core/src/domain/system-update.ts": [
    "SystemUpdate.commit_sha",
    "SystemUpdate.from_build",
    "SystemUpdate.requested_by_user_id",
    "SystemUpdate.hook_build_uuid",
    "SystemUpdate.build_uuid",
    "SystemUpdate.requested_at",
    "SystemUpdate.started_at",
    "SystemUpdate.finished_at",
    "SystemDeployment.commit_sha",
    "SystemDeployment.version_id",
    "SystemDeployment.update_id",
    "SystemDeployment.build_uuid",
    "SystemDeployment.deployed_at",
  ],
};

describe("core's types", () => {
  it("name no field after a column, but those listed with their reason", () => {
    const coreTypes = ["packages/core/src/domain", "packages/core/src/ports"].flatMap((dir) => files(join(repo, dir)));
    const unexpected = coreTypes.flatMap((file) => {
      const allowed = new Set(snakeCaseFieldsAllowed[relative(repo, file)] ?? []);
      return declaredFields(readFileSync(file, "utf8"))
        .filter((field) => field.split(".")[1]?.includes("_") && !allowed.has(field))
        .map((field) => `${relative(repo, file)}: ${field}`);
    });
    expect([...new Set(unexpected)]).toEqual([]);
  });

  it("keep flags as booleans, not the 0/1 a column keeps them as", () => {
    const coreTypes = ["packages/core/src/domain", "packages/core/src/ports"].flatMap((dir) => files(join(repo, dir)));
    const numberFlags = coreTypes.flatMap((file) =>
      [
        ...readFileSync(file, "utf8").matchAll(
          /^\s+(enabled|cascade|skipIfOpen|startOnOccurrence|is[A-Z]\w*)\??: number/gm,
        ),
      ].map((match) => `${name(file)}: ${match[1]}`),
    );
    expect(numberFlags).toEqual([]);
  });

  it("finds the fields it is meant to find", () => {
    const sample = `export type A = { id: string; created_at: string };\nexport type B = {\n  nested: { row_id: number };\n  list(): Promise<{ project_id: string }[]>;\n};`;
    expect(declaredFields(sample)).toEqual(["A.id", "A.created_at", "B.nested", "B.row_id", "B.project_id"]);
  });
});
