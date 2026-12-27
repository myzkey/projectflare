import type { Locale, pluralCategories, TranslatedLocale } from "./locales";

/** The plural suffixes i18next adds to a key when it is called with `count`. */
type PluralSuffix = "zero" | "one" | "two" | "few" | "many" | "other";

/** The plural suffixes a language uses (its `Intl.PluralRules` categories). */
export type PluralSuffixOf<L extends Locale> = (typeof pluralCategories)[L][number];

/**
 * The shape a translation must have, taken from the Japanese resource:
 * the same keys, with any string as each value.
 * A key whose text uses {{count}} may also have plural forms such as `key_one`, among `Suffix`.
 */
export type TranslationOf<T, Suffix extends PluralSuffix = PluralSuffix> = {
  [K in keyof T]: T[K] extends string ? string : TranslationOf<T[K], Suffix>;
} & {
  [K in keyof T as T[K] extends `${string}{{count}}${string}` ? `${K & string}_${Suffix}` : never]?: string;
};

type DeepPartial<T> = { [K in keyof T]?: T[K] extends string ? string : DeepPartial<T[K]> };

/**
 * One hand-translated locale's translations of a slice (`i18n/locales/<locale>.ts`): what it translates, with
 * that language's plural forms only; the rest falls back to English. The pseudo locale is made from English
 * (pseudo.ts).
 */
export type LocaleTranslation<T, L extends TranslatedLocale> = DeepPartial<TranslationOf<T, PluralSuffixOf<L>>>;

/** Every dotted key of a resource that leads to a string, such as "field.title". */
export type TranslationKey<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${TranslationKey<T[K]>}`;
}[keyof T & string];

/** The (Japanese) text at a dotted key. */
export type TranslationAt<T, Key extends string> = Key extends `${infer Head}.${infer Rest}`
  ? Head extends keyof T
    ? TranslationAt<T[Head], Rest>
    : never
  : Key extends keyof T
    ? T[Key]
    : never;

/** The names of the {{variables}} in a text. */
export type InterpolationKeys<Text> = Text extends `${string}{{${infer Name}}}${infer Rest}`
  ? Name | InterpolationKeys<Rest>
  : never;

/** No second argument for a plain text; a value for each {{variable}} otherwise. */
export type InterpolationArgs<Text> = [InterpolationKeys<Text>] extends [never]
  ? []
  : [values: Record<InterpolationKeys<Text>, string | number>];

/** A typed `t` for one namespace. */
export type Translate<T> = <Key extends TranslationKey<T>>(
  key: Key,
  ...args: InterpolationArgs<TranslationAt<T, Key>>
) => string;

/** A translation namespace, owned by the slice that uses it. */
export type Namespace<T> = {
  name: string;
  /** Japanese and English, always loaded. */
  resources: Partial<Record<Locale, unknown>>;
  /** One other language's translations (its `i18n/locales/<locale>.ts`), loaded when it is chosen. */
  load?: (locale: Locale) => Promise<unknown>;
  /** Only carries the resource type. */
  readonly shape?: T;
};
