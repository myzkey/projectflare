import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Migrations only add (docs/database.md#changing-the-schema): a release's migrations run while the previous release
// still serves, and going back to it keeps the new schema (docs/updates.md). So no migration drops or renames a
// table, column or view, changes a column's type, drops a constraint, or makes a column NOT NULL afterwards; on D1
// that also rules out rebuilding a table (create a copy, drop the old one, rename the copy). Dropping an index or a
// trigger, and updating rows, stay allowed.

const directories = ["migrations", "migrations-postgres"] as const;

/** What would break the previous release, each with why. */
const breaking: [RegExp, string][] = [
  [/\bDROP\s+(TABLE|VIEW)\b/i, "drops a table or view"],
  [/\bDROP\s+COLUMN\b/i, "drops a column"],
  [/\bRENAME\s+(TO|COLUMN)\b/i, "renames a table or column"],
  [/\bALTER\s+COLUMN\s+\S+\s+(SET\s+DATA\s+)?TYPE\b/i, "changes a column's type"],
  [/\bDROP\s+CONSTRAINT\b/i, "drops a constraint"],
  [/\bSET\s+NOT\s+NULL\b/i, "makes a column NOT NULL"],
];

/**
 * The migrations from before the rule, kept as they are: an installation that applied them must not see them change.
 * Never add to this list; a new change that needs one of these is a new table or column instead.
 */
const before: Record<string, string> = {
  "migrations/0002_task_statuses.sql": "rebuilt tasks before the first release",
  "migrations/0003_members_and_invitations.sql": "rebuilt workspace_members before the first release",
  "migrations/0004_drop_workspace_slug.sql": "dropped workspaces.slug before the first release",
};

/** The SQL without its comments, so a comment may name what it does not do. */
function code(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
}

function problems(sql: string): string[] {
  const text = code(sql);
  return breaking.filter(([pattern]) => pattern.test(text)).map(([, why]) => why);
}

const files = directories.flatMap((dir) =>
  readdirSync(new URL(`../${dir}/`, import.meta.url))
    .filter((name) => name.endsWith(".sql"))
    .map((name) => `${dir}/${name}`),
);

describe("migrations only add", () => {
  it("drop, rename or narrow nothing, but those from before the rule", () => {
    const found = files
      .filter((file) => !(file in before))
      .flatMap((file) =>
        problems(readFileSync(new URL(`../${file}`, import.meta.url), "utf8")).map((why) => `${file}: ${why}`),
      );
    expect(found).toEqual([]);
  });

  it("keeps the list of older ones exact", () => {
    for (const file of Object.keys(before)) {
      expect(files, file).toContain(file);
      expect(problems(readFileSync(new URL(`../${file}`, import.meta.url), "utf8")), file).not.toEqual([]);
    }
  });

  it("finds each kind of change in code, not in comments", () => {
    expect(problems("ALTER TABLE tasks DROP COLUMN title;")).toEqual(["drops a column"]);
    expect(problems("DROP TABLE IF EXISTS tasks;")).toEqual(["drops a table or view"]);
    expect(problems("ALTER TABLE tasks_new RENAME TO tasks;")).toEqual(["renames a table or column"]);
    expect(problems("ALTER TABLE t ALTER COLUMN n TYPE bigint;")).toEqual(["changes a column's type"]);
    expect(problems("ALTER TABLE t ALTER COLUMN n SET NOT NULL;")).toEqual(["makes a column NOT NULL"]);
    expect(problems("ALTER TABLE t DROP CONSTRAINT t_check;")).toEqual(["drops a constraint"]);
    expect(problems("-- DROP TABLE tasks\n/* RENAME TO x */\nDROP INDEX IF EXISTS tasks_idx;")).toEqual([]);
    expect(problems("CREATE TABLE a (id TEXT NOT NULL); ALTER TABLE b ADD COLUMN c TEXT;")).toEqual([]);
  });
});
