/**
 * How a name a person types finds a category or milestone of the project: case and surrounding spaces do not count
 * ("design" is the "Design" category), so a task or an import never makes a second one that differs only by case.
 */
export function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

/** The item with this name: the one spelled exactly so if there is one, otherwise one that differs only by case. */
export function findByName<T extends { name: string }>(items: readonly T[], name: string): T | undefined {
  const key = nameKey(name);
  return items.find((item) => item.name === name.trim()) ?? items.find((item) => nameKey(item.name) === key);
}
