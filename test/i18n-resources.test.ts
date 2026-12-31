/// <reference types="vite/client" />
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  apiErrorKey,
  completeLocales,
  type Locale,
  pluralCategories,
  registeredNamespaces,
  supportedLocales,
  type TranslatedLocale,
} from "@/shared/i18n";
import { commonJa } from "@/shared/i18n/common/ja";
import { pseudoOf } from "@/shared/i18n/pseudo";

// Load every slice's translations.
import.meta.glob("../apps/web/src/**/i18n/index.ts", { eager: true });

type Tree = { [key: string]: string | Tree };

function leaves(tree: Tree, prefix = ""): Array<[string, string]> {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "string" ? [[`${prefix}${key}`, value] as [string, string]] : leaves(value, `${prefix}${key}.`),
  );
}

/** The words of a text besides its {{variables}}. */
const words = (text: string) =>
  text
    .replace(/\{\{\w+\}\}/g, " ")
    .split(/\s+/)
    .filter((word) => /\p{L}/u.test(word)).length;
const variables = (text: string) => [...new Set([...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]))].sort();
const pluralSuffix = /_(zero|one|two|few|many|other)$/;
/** "count_one" is a plural form of "count". */
const baseKey = (key: string) => key.replace(pluralSuffix, "");

/** The locales translated by hand besides ja and en (pseudo is made from English). */
const handTranslated = supportedLocales.filter(
  (locale): locale is TranslatedLocale => !["ja", "en", "pseudo"].includes(locale),
);
const namespaces = registeredNamespaces();
// The other languages load on demand in the app, one file each: here, all of them, to check them with the rest.
const others: Array<Partial<Record<Locale, unknown>>> = await Promise.all(
  namespaces.map(async (namespace) => {
    const loaded = await Promise.all(
      handTranslated.map(async (locale) => [locale, await namespace.load?.(locale)] as const),
    );
    return Object.fromEntries(loaded.filter(([, resource]) => resource && Object.keys(resource).length > 0));
  }),
);
const allResources = (index: number) => ({ ...namespaces[index].resources, ...others[index] });

/**
 * The keys a locale misses: each of Japanese's keys, and for a key English gives plural forms (`count_one`),
 * the locale's own forms besides `other` (which is the key itself, or `key_other`).
 */
function missingKeys(index: number, locale: Exclude<Locale, "pseudo">): string[] {
  const resource = new Map(leaves((allResources(index)[locale] ?? {}) as Tree));
  const en = leaves(namespaces[index].resources.en as Tree).map(([key]) => key);
  return leaves(namespaces[index].resources.ja as Tree).flatMap(([key]) => {
    const missing = resource.has(key) || resource.has(`${key}_other`) ? [] : [key];
    const plural = en.some((other) => other !== key && baseKey(other) === key);
    const forms = plural ? pluralCategories[locale].filter((category) => category !== "other") : [];
    return [...missing, ...forms.map((form) => `${key}_${form}`).filter((form) => !resource.has(form))];
  });
}
/** Locales written in Latin script, where a label starts with a capital letter as in English. */
const latinScript = ["de", "es-419", "es-ES", "eu", "fr", "id", "nb", "pl", "pt-BR"];
/** Texts that stay in English on purpose: names of a field in another product's settings. */
const keptInEnglish = new Set(["integrations.payloadUrl", "integrations.slackWebhookUrl"]);

describe("translations", () => {
  it("keeps the other languages out of the first load", () => {
    for (const namespace of namespaces) expect(Object.keys(namespace.resources).sort()).toEqual(["en", "ja"]);
    expect(others.some((resources) => Object.keys(resources).length > 0)).toBe(true);
  });

  it("loads every slice's namespace", () => {
    expect(namespaces.map((namespace) => namespace.name).sort()).toEqual(
      expect.arrayContaining(["common", "task", "comment", "layout", "wiki", "integrations", "plugins"]),
    );
  });

  describe.each(namespaces.map((namespace, index) => [namespace.name, namespace, index] as const))(
    "%s",
    (_name, namespace, index) => {
      const ja = new Map(leaves(namespace.resources.ja as Tree));

      it.each(Object.entries(allResources(index)).filter(([locale]) => locale !== "ja"))(
        "%s uses only Japanese's keys, with the same {{variables}} and its own plural forms",
        (locale, resource) => {
          const categories: readonly string[] = pluralCategories[locale as Locale];
          const problems = leaves(resource as Tree).flatMap(([key, text]) => {
            const source = ja.get(key) ?? ja.get(baseKey(key));
            if (source === undefined) return [`${key} is not in ja`];
            const plural = ja.has(key) ? undefined : key.match(pluralSuffix)?.[1];
            if (!plural) return variables(text).join() === variables(source).join() ? [] : [`${key}: {{variables}}`];
            // A plural form may leave the number out ("one task" as a word), never another variable.
            const withoutCount = (names: string[]) => names.filter((name) => name !== "count").join();
            return [
              ...(plural === "zero" || categories.includes(plural)
                ? []
                : [`${key}: ${locale} has no "${plural}" plural form`]),
              ...(withoutCount(variables(text)) === withoutCount(variables(source)) ? [] : [`${key}: {{variables}}`]),
            ];
          });
          expect(problems).toEqual([]);
        },
      );

      it.each(Object.entries(others[index]))(
        "%s translates the text, not only copies the English",
        (locale, resource) => {
          const en = new Map(leaves(namespace.resources.en as Tree));
          const english = (key: string) => en.get(key) ?? en.get(baseKey(key)) ?? "";
          const texts = leaves(resource as Tree);
          // One word may well be the same (Description, Gantt, "{{count}} pages"), and a text with no words besides
          // its {{variables}} ("{{from}} – {{to}}", ", ") is the same in every language; a phrase left in English is
          // not translated.
          const copied = texts.filter(
            ([key, text]) =>
              !keptInEnglish.has(`${namespace.name}.${key}`) && words(english(key)) > 1 && text === english(key),
          );
          expect(copied, `${locale}: left in English`).toEqual([]);
          const lowercase = latinScript.includes(locale)
            ? texts.filter(([key, text]) => /^\p{Lu}/u.test(english(key)) && /^\p{Ll}/u.test(text))
            : [];
          expect(lowercase, `${locale}: starts in lowercase where English starts with a capital`).toEqual([]);
        },
      );

      it("has every key in English", () => {
        const en = new Map(leaves(namespace.resources.en as Tree));
        expect([...ja.keys()].filter((key) => !en.has(key))).toEqual([]);
      });
    },
  );
});

describe("complete locales", () => {
  it("uses each language's plural forms as Intl.PluralRules gives them", () => {
    for (const locale of supportedLocales.filter((locale) => locale !== "pseudo")) {
      const categories = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
      expect([...pluralCategories[locale]].sort(), locale).toEqual([...categories].sort());
    }
  });

  it.each(completeLocales)("%s has every key of every slice", (locale) => {
    const missing = namespaces.flatMap((namespace, index) =>
      missingKeys(index, locale).map((key) => `${namespace.name}.${key}`),
    );
    expect(missing, `${locale} misses these keys`).toEqual([]);
  });
});

describe("API error messages", () => {
  const common = namespaces.findIndex((namespace) => namespace.name === "common");
  const codes = Object.keys(commonJa.apiErrors);

  it.each(handTranslated)("%s has a message for every API error code", (locale) => {
    const apiErrors = (others[common] as Record<string, { apiErrors?: Record<string, string> }>)[locale]?.apiErrors;
    expect(Object.keys(apiErrors ?? {}).sort()).toEqual([...codes].sort());
  });

  // The API client's own codes (packages/admin): a request that reached no server, or an answer without a code.
  it("names only codes the server or the API client answers with", () => {
    const source = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
          ? source(join(dir, entry.name))
          : entry.name.endsWith(".ts")
            ? [readFileSync(join(dir, entry.name), "utf8")]
            : [],
      );
    const server = [
      ...source("packages/core/src"),
      ...source("packages/cloudflare/src"),
      ...source("packages/admin/src"),
    ].join("\n");
    const missing = codes.filter((code) => !server.includes(`"${code}"`));
    expect(missing).toEqual([]);
  });

  it("finds the message of an error or of a bare code", () => {
    expect(apiErrorKey(Object.assign(new Error("Request failed"), { code: "wiki_slug_taken" }))).toBe(
      "apiErrors.wiki_slug_taken",
    );
    expect(apiErrorKey("instance_read_only")).toBe("apiErrors.instance_read_only");
    expect(apiErrorKey("toString")).toBeNull();
    expect(apiErrorKey(new Error("no code"))).toBeNull();
  });
});

describe("pseudo locale", () => {
  it("is made from English, every key wrapped", () => {
    for (const namespace of namespaces) {
      const en = leaves(namespace.resources.en as Tree);
      expect(leaves(pseudoOf(namespace.resources.en))).toEqual(en.map(([key, text]) => [key, `[!! ${text} !!]`]));
    }
  });

  it("is not written by hand", async () => {
    for (const namespace of namespaces) expect(await namespace.load?.("pseudo")).toBeUndefined();
  });
});
