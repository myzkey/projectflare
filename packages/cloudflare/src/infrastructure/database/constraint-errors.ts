/**
 * What a database refusal means to the caller (docs/database.md, "Identity and integrity"). Business rules are
 * checked in the domain (packages/core); the database keeps only identity and referential integrity (primary and
 * unique keys, foreign keys, NOT NULL and the CHECKs its tables were created with). Should a write still break one of
 * those, the caller gets a 409 or a 400 rather than a 500. The answer never holds the SQL, the values or the
 * database's own message: at most a constraint's name.
 *
 * D1 (and node:sqlite in tests) report SQLite's message: "UNIQUE constraint failed: ...", "CHECK constraint failed:
 * ...", "FOREIGN KEY constraint failed", "NOT NULL constraint failed: ...". PostgreSQL reports an SQLSTATE: 23505
 * unique, 23514 check, 23503 foreign key, 23502 not null, 22xxx a value of the wrong kind or size.
 */
import { ApplicationError } from "@projectflare/core/domain/errors";

/** A constraint's name (not an expression or a column list), which is safe to show. */
const namePattern = /^[a-z][a-z0-9_]{0,62}$/;

/** The error's own messages and codes, and its causes' (D1 and Kysely may wrap the driver's error). */
function partsOf(error: unknown) {
  const messages: string[] = [];
  const codes: string[] = [];
  let constraint: string | null = null;
  let current: unknown = error;
  for (let depth = 0; current && typeof current === "object" && depth < 5; depth++) {
    const record = current as { message?: unknown; code?: unknown; constraint?: unknown; cause?: unknown };
    if (typeof record.message === "string") messages.push(record.message);
    if (typeof record.code === "string") codes.push(record.code);
    if (!constraint && typeof record.constraint === "string") constraint = record.constraint;
    current = record.cause;
  }
  return { message: messages.join("\n"), codes, constraint };
}

/**
 * The ApplicationError for a constraint the database refused a write with, or null for any other error:
 * 409 `conflict` (a primary or unique key); 400 `invalid_value` (CHECK, NOT NULL, foreign key, or a value of the
 * wrong kind), with `constraint` when PostgreSQL names a CHECK; 400 `value_too_long` (past D1's 2,000,000 bytes).
 */
export function constraintError(error: unknown): ApplicationError | null {
  if (!error || typeof error !== "object" || error instanceof ApplicationError) return null;
  const { message, codes, constraint } = partsOf(error);
  const sqlstate = codes.find((code) => /^[0-9][0-9A-Z]{4}$/.test(code));

  if (sqlstate === "23505" || /UNIQUE constraint failed|SQLITE_CONSTRAINT_(UNIQUE|PRIMARYKEY)/.test(message)) {
    return new ApplicationError("conflict", 409);
  }
  if (sqlstate === "23514") {
    return new ApplicationError(
      "invalid_value",
      400,
      constraint && namePattern.test(constraint) ? { constraint } : undefined,
    );
  }
  // Another integrity constraint (23xxx), or a value PostgreSQL cannot take (22xxx: not a number, out of range, NUL).
  if (sqlstate?.startsWith("23") || sqlstate?.startsWith("22")) return new ApplicationError("invalid_value", 400);
  if (
    /(CHECK|FOREIGN KEY|NOT NULL) constraint failed|SQLITE_CONSTRAINT|SQLITE_MISMATCH|datatype mismatch/.test(message)
  ) {
    return new ApplicationError("invalid_value", 400);
  }
  if (/SQLITE_TOOBIG|string or blob too big/i.test(message)) return new ApplicationError("value_too_long", 400);
  return null;
}

/**
 * Whether the database refused a write for a unique key (or primary key). With `about`, only one whose message or
 * constraint name mentions it (a column or index name, e.g. "slug": SQLite names the columns, PostgreSQL the
 * constraint or index). A repository uses it to answer a write that lost a race for a key, e.g. a name made twice
 * at the same time, as its port says, instead of a generic 409.
 */
export function isUniqueViolation(error: unknown, about?: string): boolean {
  if (!error || typeof error !== "object" || error instanceof ApplicationError) return false;
  const { message, codes, constraint } = partsOf(error);
  const unique =
    codes.includes("23505") || /UNIQUE constraint failed|SQLITE_CONSTRAINT_(UNIQUE|PRIMARYKEY)/.test(message);
  return unique && (!about || message.includes(about) || Boolean(constraint?.includes(about)));
}

/** True once the write is done; false when it broke a unique key about `about` (`isUniqueViolation`). */
export async function writtenUnlessTaken(write: Promise<unknown>, about: string): Promise<boolean> {
  try {
    await write;
    return true;
  } catch (error) {
    if (isUniqueViolation(error, about)) return false;
    throw error;
  }
}

/** The error as the caller should see it: a refused constraint as its ApplicationError, anything else as it is. */
export function asCallerError(error: unknown): unknown {
  return constraintError(error) ?? error;
}
