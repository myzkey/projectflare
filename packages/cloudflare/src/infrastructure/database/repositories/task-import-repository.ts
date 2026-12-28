import { projectMembersOf } from "@projectflare/core/domain/access";
import { taskKeyOf } from "@projectflare/core/domain/project";
import type { TaskFlowPorts } from "@projectflare/core/ports/task-flow";
import type { TaskImportPorts } from "@projectflare/core/ports/task-import";
import { sql } from "kysely";
import { database, type SqlDialectName, sqlList } from "../database";
import type { Env } from "../../cloudflare/env";
import { createD1AuditLog } from "./audit-log-repository";
import { createD1MemberRepository } from "./member-repository";
import { projectWorkspaceId } from "./project-repository";
import { createTasksInOrder } from "./task-repository";

/**
 * What a CSV import reads and writes besides the task flow's ports (docs/csv-import.md): plain persistence. Who owns
 * an import and whether it is finished are decided by `importTasksUseCase` / `finishTaskImportUseCase` from what
 * these return.
 */
export function createTaskImportPorts(env: Env): Omit<TaskImportPorts, keyof TaskFlowPorts> {
  const members = createD1MemberRepository(env);
  return {
    people: {
      listProjectMembers: async (projectId) => projectMembersOf(await members.listProjectMemberships(projectId)),
    },
    writer: { createMany: (items) => createTasksInOrder(env, items) },
    existing: {
      async keysNumbered(projectId, numbers) {
        const { db, dialect } = database(env);
        const rows = await db
          .selectFrom("tasks as t")
          .innerJoin("projects as p", "p.id", "t.project_id")
          .select(["p.key", "t.number"])
          .where("t.project_id", "=", projectId)
          .where("t.number", "in", integerList(dialect, numbers))
          .execute();
        return rows.flatMap((row) => taskKeyOf(row.key, Number(row.number)) ?? []);
      },
      async titled(projectId, { titles, dueOns }) {
        const { db, dialect } = database(env);
        const dates = dueOns.filter((dueOn) => dueOn !== null);
        // Found from tasks_project_title_key_idx by the forms the titles may be stored in, with or without a due date;
        // a title with too many such forms is matched as before, reading the tasks of the dates the rows name.
        const forms: string[] = [];
        const tooMany: string[] = [];
        for (const title of titles) {
          const stored = storedTitleKeys(title);
          if (stored) forms.push(...stored);
          else tooMany.push(title);
        }
        const titleKey = storedTitleKey(dialect);
        const rows = await db
          .selectFrom("tasks as t")
          .select(["t.title", "t.due_on"])
          .where("t.project_id", "=", projectId)
          .where((eb) =>
            eb.or([
              eb("t.due_on", "in", sqlList(dialect, dates)),
              // As `duplicateKey` reads them, no due date and an empty one are the same.
              ...(dueOns.includes(null) ? [eb("t.due_on", "is", null), eb("t.due_on", "=", "")] : []),
            ]),
          )
          .where((eb) =>
            eb.or([
              eb(titleKey, "in", sqlList(dialect, forms)),
              ...(tooMany.length ? [titleMayBe(dialect, tooMany)] : []),
            ]),
          )
          .execute();
        return rows.map((row) => ({ title: row.title, dueOn: row.due_on }));
      },
    },
    audit: createD1AuditLog(env),
    workspaceOf: (projectId) => projectWorkspaceId(env, projectId),
    async countImported(projectId, importId) {
      const row = await database(env)
        .db.selectFrom("task_events")
        .select((eb) => eb.fn.countAll<number>().as("count"))
        .where("project_id", "=", projectId)
        .where("operation_id", "=", importId)
        .where("field", "=", "created")
        .executeTakeFirst();
      return Number(row?.count ?? 0);
    },
    async importActors(projectId, importId) {
      const rows = await database(env)
        .db.selectFrom("task_events")
        .select("actor_user_id")
        .distinct()
        .where("project_id", "=", projectId)
        .where("operation_id", "=", importId)
        .where("field", "=", "created")
        .execute();
      // An event without an actor (not one an import writes) still marks the id as someone else's.
      return rows.map((row) => row.actor_user_id ?? "");
    },
    async finishedBy(projectId, importId) {
      const row = await database(env)
        .db.selectFrom("audit_logs")
        .select("actor_user_id")
        .where("project_id", "=", projectId)
        .where("operation_id", "=", importId)
        .where("action", "=", "tasks.imported")
        .executeTakeFirst();
      return row ? (row.actor_user_id ?? "") : null;
    },
  };
}

/** Integers for `IN`, bound as one JSON parameter (D1 takes 100 parameters a statement). */
function integerList(dialect: SqlDialectName, values: readonly number[]) {
  const json = JSON.stringify(values);
  return dialect === "postgres"
    ? sql<number>`(SELECT CAST(value AS INTEGER) FROM json_array_elements_text(CAST(${json} AS json)))`
    : sql<number>`(SELECT CAST(value AS INTEGER) FROM json_each(${json}))`;
}

/** The characters JavaScript's `trim()` takes off (SQL's takes spaces only). */
const trimmedByJavaScript = [
  ..." \t\n\v\f\r\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff",
];

/**
 * A task's title as tasks_project_title_key_idx holds it (migrations/0045_task_title_index.sql, written alike there):
 * trimmed of what JavaScript's `trim()` takes off, with A–Z only in lower case (`COLLATE "C"` on PostgreSQL).
 */
function storedTitleKey(dialect: SqlDialectName) {
  const codes = trimmedByJavaScript.map((character) => character.codePointAt(0) as number);
  return dialect === "postgres"
    ? sql<string>`lower(btrim(t.title, ${sql.raw(codes.map((code) => `chr(${code})`).join(" || "))}) COLLATE "C")`
    : sql<string>`lower(trim(t.title, ${sql.raw(`char(${codes.join(", ")})`)}))`;
}

/** A title with more forms than this is matched without tasks_project_title_key_idx (titleMayBe). */
const maxStoredTitleKeys = 32;

/**
 * Characters whose lower case is not that of their upper case, so `toUpperCase` does not find them from it: "İ"
 * (lower case "i̇", two characters), titlecase digraphs, Greek with a iota subscript, the Kelvin, ångström and ohm
 * signs, "ϴ" and "ẞ". test/task-write-reads.test.ts checks this against every character.
 */
export const lowerCaseOnlyFrom =
  "\u0130\u01c5\u01c8\u01cb\u01f2\u03f4\u1e9e\u1f88\u1f89\u1f8a\u1f8b\u1f8c\u1f8d\u1f8e\u1f8f\u1f98\u1f99\u1f9a\u1f9b\u1f9c\u1f9d\u1f9e\u1f9f\u1fa8\u1fa9\u1faa\u1fab\u1fac\u1fad\u1fae\u1faf\u1fbc\u1fcc\u1ffc\u2126\u212a\u212b";
let lowerCaseSources: Map<string, string[]> | undefined;

/**
 * Every key (storedTitleKey) of a title that `duplicateKey` reads as `title` (given trimmed and in lower case), or
 * null past `maxStoredTitleKeys`. A stored character the database leaves as it is but JavaScript lower-cases into
 * one of the title's is either the upper case of that character, or one of `lowerCaseOnlyFrom`; A–Z need no other
 * form, the database folds them. It may name a few keys no title has; the use case compares exactly.
 */
export function storedTitleKeys(title: string): string[] | null {
  if (!lowerCaseSources) {
    lowerCaseSources = new Map();
    for (const character of lowerCaseOnlyFrom) {
      const lower = character.toLowerCase();
      lowerCaseSources.set(lower, [...(lowerCaseSources.get(lower) ?? []), character]);
    }
  }
  const characters = [...title];
  // The keys of each start of the title, the first `index` characters: one longer at each step, or two for "İ".
  const prefixes: Set<string>[] = [new Set([""])];
  for (let index = 0; index < characters.length; index++) {
    const before = prefixes[index] ?? new Set<string>();
    const character = characters[index] as string;
    const upper = character.toUpperCase();
    const forms = new Set([character, ...(lowerCaseSources.get(character) ?? [])]);
    if (upper !== character && [...upper].length === 1 && !/[A-Z]/.test(upper)) forms.add(upper);
    const next = (prefixes[index + 1] ??= new Set());
    for (const prefix of before) for (const form of forms) next.add(prefix + form);
    const pair = character + (characters[index + 1] ?? "");
    for (const form of lowerCaseSources.get(pair) ?? []) {
      const after = (prefixes[index + 2] ??= new Set());
      for (const prefix of before) after.add(prefix + form);
    }
    if (next.size > maxStoredTitleKeys || (prefixes[index + 2]?.size ?? 0) > maxStoredTitleKeys) return null;
  }
  return [...(prefixes[characters.length] ?? [])];
}

/**
 * Whether a task's title may be one of `titles` once trimmed and lower-cased in JavaScript (`duplicateKey`): never
 * false for one that is, sometimes true for one that is not. SQL's `lower()` folds A–Z only (both databases, as
 * `COLLATE "C"`) and its `trim()` takes spaces only, so a title of printable ASCII is compared exactly. Any other
 * title is kept when its length could be one of theirs: lower-casing keeps a string's length in code points, but
 * for "İ", which becomes "i" and a combining dot (so a title may be one shorter for each of those), and a title
 * that starts or ends with what JavaScript trims is always kept.
 */
function titleMayBe(dialect: SqlDialectName, titles: readonly string[]) {
  const lengths = new Set<string>();
  for (const title of titles) {
    const length = [...title].length;
    const dotted = title.split("i\u0307").length - 1;
    for (let shorter = 0; shorter <= dotted; shorter++) lengths.add(String(length - shorter));
  }
  const [beyondAscii, folded] =
    dialect === "postgres"
      ? [sql`(t.title COLLATE "C" ~ '[^ -~]')`, sql`lower(trim(t.title) COLLATE "C")`]
      : [sql`(t.title GLOB '*[^ -~]*')`, sql`lower(trim(t.title))`];
  const padding = sqlList(dialect, trimmedByJavaScript);
  return sql<boolean>`((NOT ${beyondAscii} AND ${folded} IN ${sqlList(dialect, titles)}) OR (${beyondAscii} AND (CAST(length(t.title) AS TEXT) IN ${sqlList(dialect, [...lengths])} OR substr(t.title, 1, 1) IN ${padding} OR substr(t.title, length(t.title), 1) IN ${padding})))`;
}
