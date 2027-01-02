import { readdirSync } from "node:fs";
import { join } from "node:path";

function walk(dir: string, match: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    // Never sources of the repository, wherever the walk starts.
    if (entry.name === "node_modules" || entry.name === "dist") return [];
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path, match) : match.test(entry.name) ? [path] : [];
  });
}

/**
 * The files under `dir` whose name matches (TypeScript sources unless told otherwise), for the tests that read the
 * sources. It fails when there are none: a check over a directory that moved would otherwise pass by reading nothing.
 */
export function sourceFiles(dir: string, match: RegExp = /\.tsx?$/): string[] {
  const found = walk(dir, match);
  if (found.length === 0) throw new Error(`No source files under ${dir}: was it moved?`);
  return found;
}
