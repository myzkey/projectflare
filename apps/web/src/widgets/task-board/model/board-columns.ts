/** Cards a column shows at first, and how many more each "show more" reveals. */
export const boardColumnPageSize = 50;

/**
 * Items in a list per column key, in one pass and in their order. Items whose key has no column are left out.
 */
export function groupByColumn<T>(
  items: readonly T[],
  columnKeys: readonly string[],
  keyOf: (item: T) => string,
): Map<string, T[]> {
  const columns = new Map<string, T[]>(columnKeys.map((key) => [key, []]));
  for (const item of items) columns.get(keyOf(item))?.push(item);
  return columns;
}

/**
 * The cards a column shows: the first `limit`, then any later card in `keep` (e.g. the open card, or one just moved
 * here, which must not disappear behind "show more"), in the column's order. `hidden` is how many are left out.
 */
export function visibleColumnItems<T extends { id: string }>(
  items: readonly T[],
  limit: number,
  keep: ReadonlySet<string>,
): { shown: T[]; hidden: number } {
  if (items.length <= limit) return { shown: [...items], hidden: 0 };
  const shown = items.slice(0, limit);
  if (keep.size)
    for (let index = limit; index < items.length; index++) {
      const item = items[index] as T;
      if (keep.has(item.id)) shown.push(item);
    }
  return { shown, hidden: items.length - shown.length };
}
