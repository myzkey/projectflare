/**
 * A port of the demo (no database), from the answers it gives: any other method fails as a SQL repository without
 * its database does (a plain error, which the routes answer as a 500), so the demo answers exactly what it answered
 * before its adapters were split from the SQL ones.
 */
export function unstored<T extends object>(answers: Partial<T>): T {
  return new Proxy(answers, {
    get(target, property, receiver) {
      if (property in target) return Reflect.get(target, property, receiver);
      // Not a thenable, and nothing for inspection or JSON: only the port's own methods fail.
      if (typeof property === "symbol" || property === "then" || property === "toJSON") return undefined;
      return async () => {
        throw new Error("database_required");
      };
    },
  }) as T;
}
