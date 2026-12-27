/**
 * Edits of a task made at the same time: an edit made against what it opened, while someone else changed the task.
 * The fields are compared by name and value (plain values: text, numbers, null, lists of them).
 */
export type TaskFieldValues = Readonly<Record<string, unknown>>;

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The fields of `after` whose value differs from `before`'s. */
export function changedTaskFields<T extends TaskFieldValues>(after: T, before: TaskFieldValues): Partial<T> {
  return Object.fromEntries(
    Object.entries(after).filter(([key, value]) => !sameValue(value, before[key])),
  ) as Partial<T>;
}

/**
 * Of the fields an edit changed (`mine`, from what it `opened`), those the other side changed too, to another value
 * (`current`: the task as it is now): saving them would overwrite that change. A change made elsewhere to a field
 * this edit left alone, or to the same value, is no conflict, and both changes can be kept.
 */
export function conflictingTaskFields(input: {
  opened: TaskFieldValues;
  mine: TaskFieldValues;
  current: TaskFieldValues;
}): string[] {
  const theirs = changedTaskFields(input.current, input.opened);
  return Object.keys(input.mine).filter((key) => key in theirs && !sameValue(input.mine[key], theirs[key]));
}
