/**
 * A row a project holds at most `max` of (a limit the use case owns, packages/core), written so that writes made at
 * the same time never take the project past it: the count and the insert are one atomic step. The database only
 * runs the write; the limit and what a refusal means stay in the domain.
 *
 * D1: one `INSERT ... SELECT ... WHERE (SELECT COUNT(*) ...) < max` statement. SQLite runs a statement (and D1 a
 * batch) alone, so nothing is inserted between the count and the insert.
 *
 * PostgreSQL: under READ COMMITTED that statement alone is not safe (two transactions each count with a snapshot
 * that does not show the other's row). The transaction first locks the project's row, so every limited insert of the
 * project waits for the one before it to commit; the count then runs as a new statement, whose snapshot shows what
 * that one committed. FOR NO KEY UPDATE is the weakest lock that excludes itself: it does not hold up writes that
 * only reference the project (the foreign key checks of its tasks, pages, ...).
 */
import { type RawBuilder, sql } from "kysely";
import type { SqlDatabase } from "./database";
import type { Database } from "./schema";

type LimitedTable = "wiki_pages" | "task_templates" | "task_statuses";
type Row = Record<string, unknown>;

/**
 * Inserts `row` into `table` unless the project already holds `max` rows there, and then `after` (a row of another
 * table that belongs to it) in the same transaction, only if `row` was inserted. True once written; false, writing
 * nothing, when the project is full. Any other failure (a unique key, a missing project) throws, writing nothing.
 */
export async function insertWithinProjectLimit(
  { db, batch, dialect }: SqlDatabase,
  write: { table: LimitedTable; row: Row; projectId: string; max: number; after?: { table: keyof Database; row: Row } },
): Promise<boolean> {
  const { table, row, projectId, max, after } = write;
  const count = (trx: SqlDatabase["db"]) =>
    trx
      .selectFrom(table)
      .select((eb) => eb.fn.countAll<number>().as("count"))
      .where("project_id", "=", projectId);
  if (dialect === "postgres") {
    return db.transaction().execute(async (trx) => {
      await trx.selectFrom("projects").select("id").where("id", "=", projectId).forNoKeyUpdate().execute();
      const counted = await count(trx).executeTakeFirst();
      if (Number(counted?.count ?? 0) >= max) return false;
      // The rows come from the tables' mappers; Kysely cannot check a row against a table chosen at run time.
      await trx
        .insertInto(table)
        .values(row as never)
        .execute();
      if (after)
        await trx
          .insertInto(after.table)
          .values(after.row as never)
          .execute();
      return true;
    });
  }
  const [inserted] = await batch([
    insertSelect(table, row, sql`(${count(db)}) < ${max}`).compile(db),
    // changes(): the rows the statement before inserted, so `after` follows only a row that was written.
    ...(after ? [insertSelect(after.table, after.row, sql`changes() = 1`).compile(db)] : []),
  ]);
  return Number(inserted?.numAffectedRows ?? 0) === 1;
}

/** `INSERT INTO table (columns) SELECT values WHERE condition`: the row is inserted only when the condition holds. */
function insertSelect(table: keyof Database, row: Row, condition: RawBuilder<unknown>) {
  const columns = Object.keys(row).filter((column) => row[column] !== undefined);
  return sql`INSERT INTO ${sql.table(table)} (${sql.join(columns.map((column) => sql.ref(column)))})
    SELECT ${sql.join(columns.map((column) => row[column]))} WHERE ${condition}`;
}
