import { invalid } from "./values/brand";
import { parseTaskKey, projectKeyMaxLength } from "./project";

/**
 * A task named in text, as GitHub names issues: `#123` (task 123 of the project the text belongs to) or `PF-123`
 * (task 123 of the project with the key PF, in the same organization). `index` is where it starts in the text.
 */
export type TaskReference = {
  index: number;
  /** As written: "#123" or "PF-123". */
  text: string;
  /** The project's key, uppercase; null for "#123" (the text's own project). */
  projectKey: string | null;
  number: number;
};

/**
 * Where a reference may stand: not after a Latin letter, a digit or `_` (so `abc#12` and `x2PF-1` are no reference,
 * as a mention's `@` is not), nor after `& # / . @ -` (an entity, `##12`, a URL's path or fragment `x/#12`, a file
 * name, an email). Other scripts and punctuation may come right before it (`タスク#12`, `(#12)`, `「PF-3」`). It must
 * not run on into a Latin letter, a digit or `_`, nor into `-` or `.` followed by one (`#12abc`, `PF-1-2`, `#1.5`).
 * Numbers start at 1 and have at most 9 digits; keys are uppercase, as projects' keys are (`isProjectKey`).
 * Code, links and URLs are not text: the Markdown renderer gives only plain text to `findTaskReferences`.
 */
const referenceStart = String.raw`(?<![A-Za-z0-9_&#/.@-])`;
const referenceKey = String.raw`([A-Z][A-Z0-9]{1,${projectKeyMaxLength - 1}})`;
const referencePattern = new RegExp(
  String.raw`${referenceStart}(?:#|${referenceKey}-)([1-9][0-9]{0,8})(?![A-Za-z0-9_]|[-.][A-Za-z0-9_])`,
  "g",
);

/** The longest query `typedTaskReference` takes after `#` or `PF-`. */
const typedQueryMaxLength = 50;

/** A reference being written, up to the caret: see typedTaskReference. */
const typedPattern = new RegExp(
  String.raw`${referenceStart}(?:#|${referenceKey}-)([^\s#@]{0,${typedQueryMaxLength}})$`,
);

export type TypedTaskReference = { index: number; text: string; projectKey: string | null; query: string };

/**
 * A reference being written at the end of `text` (the text before the caret), standing where `findTaskReferences`
 * takes one: `#`, `#12`, `#login`, `PF-`, `PF-12` or `PF-ログイン`. `query` is what follows `#` or `PF-`, up to the
 * caret (no white space, no `#` or `@`, at most 50 characters); `projectKey` is null for `#`. For suggestions while
 * writing: the reference a suggestion writes is one `findTaskReferences` finds.
 */
export function typedTaskReference(text: string): TypedTaskReference | null {
  const match = typedPattern.exec(text);
  if (!match) return null;
  return { index: match.index, text: match[0], projectKey: match[1] ?? null, query: match[2] ?? "" };
}

/** The task references in a run of plain text, in order (see referencePattern for where one may stand). */
export function findTaskReferences(text: string): TaskReference[] {
  if (!text.includes("#") && !text.includes("-")) return [];
  return [...text.matchAll(referencePattern)].map((match) => ({
    index: match.index,
    text: match[0],
    projectKey: match[1] ?? null,
    number: Number(match[2]),
  }));
}

/** The task key a reference names (PF-123), with `#123` taken as a task of the project with `currentProjectKey`. */
export function referencedTaskKey(reference: TaskReference, currentProjectKey: string | null | undefined) {
  const key = reference.projectKey ?? currentProjectKey;
  return key ? `${key}-${reference.number}` : null;
}

/** The most task keys one lookup takes (`GET /api/workspaces/:id/tasks/by-key`): a document's references. */
export const maxTaskKeyLookup = 50;

/**
 * The task keys of a lookup, as sent (`?keys=PF-1,WEB-2`, case ignored): each a task key, at most
 * `maxTaskKeyLookup` of them once repeats are dropped. Empty (or left out) is none. Anything else is
 * `400 invalid_task_keys` with `field: "keys"`.
 */
export function parseTaskKeyList(value: unknown): { key: string; number: number }[] {
  if (value === undefined || value === null) return [];
  if (typeof value !== "string") invalid("invalid_task_keys", "keys");
  const seen = new Map<string, { key: string; number: number }>();
  for (const part of value.split(",")) {
    if (!part.trim()) continue;
    const parsed = parseTaskKey(part);
    if (!parsed) invalid("invalid_task_keys", "keys");
    seen.set(`${parsed.key}-${parsed.number}`, parsed);
  }
  if (seen.size > maxTaskKeyLookup) invalid("invalid_task_keys", "keys");
  return [...seen.values()];
}
