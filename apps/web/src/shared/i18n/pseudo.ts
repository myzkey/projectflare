type Tree = { [key: string]: string | Tree };

/**
 * The pseudo locale: every English text in `[!! … !!]`, so text that skips translation, or is cut off, stands out.
 * Made from English when chosen, so it never misses a key or goes stale.
 */
export function pseudoOf(english: unknown): Tree {
  return Object.fromEntries(
    Object.entries(english as Tree).map(([key, value]) => [
      key,
      typeof value === "string" ? `[!! ${value} !!]` : pseudoOf(value),
    ]),
  );
}
