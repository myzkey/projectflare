import type { Locale } from "./locales";
import type { Namespace, TranslationOf } from "./types";

const registry = new Map<string, Namespace<unknown>>();
/** The running app's i18next, told of each namespace declared after it started (one app at a time). */
let listener: ((namespace: Namespace<unknown>) => void) | null = null;

/**
 * Declares a slice's translations. Japanese is the source of truth: English must have exactly
 * its keys, other languages may translate part of them. Each other language is one file,
 * `i18n/locales/<locale>.ts` (lowercase, e.g. `pt-br.ts`) whose default export is checked with
 * `satisfies LocaleTranslation<typeof sliceJa, "pt-BR">`; pass `import.meta.glob("./locales/*.ts")` as `locales`.
 * Only the chosen language's file loads, so the first page carries Japanese and English alone.
 */
export function defineNamespace<T>(
  name: string,
  resources: { ja: T; en: TranslationOf<T> },
  locales?: Record<string, () => Promise<unknown>>,
): Namespace<T> {
  const load = locales && ((locale: Locale) => loadLocale(locales, locale));
  const namespace: Namespace<T> = { name, resources, load };
  registry.set(name, namespace);
  // A slice of a page loaded later (code splitting) joins the running app.
  listener?.(namespace as Namespace<unknown>);
  return namespace;
}

/** A language's file among a slice's `locales/*.ts`, or nothing when the slice has none for it. */
async function loadLocale(locales: Record<string, () => Promise<unknown>>, locale: Locale) {
  const file = locales[`./locales/${locale.toLowerCase()}.ts`];
  if (!file) return undefined;
  const module = (await file()) as { default?: unknown };
  return module.default;
}

/** The namespaces declared so far, to load into i18next. */
export function registeredNamespaces() {
  return [...registry.values()];
}

/** Calls back with each namespace declared from now on, in place of any earlier listener. */
export function onNamespaceDefined(next: (namespace: Namespace<unknown>) => void) {
  listener = next;
}
