import type { TextQuery } from "@projectflare/core/domain/task-query";

/**
 * A LIKE pattern for text that contains `query` (a core `TextQuery`), to compare with the column's text in lower case
 * with `ESCAPE '\'`. `%`, `_` and `\` match themselves (escaped with `\`). Only A–Z are folded, as both databases
 * fold them alike (SQLite's lower() and PostgreSQL's under the "C" collation): Japanese has no case, and other
 * letters match as written.
 */
export function containsPattern(query: TextQuery | string): string {
  const folded = query.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
  return `%${folded.replace(/[\\%_]/g, (special) => `\\${special}`)}%`;
}
