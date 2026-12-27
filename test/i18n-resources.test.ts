/// <reference types="vite/client" />
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { apiErrorKey, registeredNamespaces, supportedLocales } from "@/shared/i18n";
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

const variables = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort();
/** "count_one" is a plural form of "count". */
const baseKey = (key: string) => key.replace(/_(zero|one|two|few|many|other)$/, "");

const namespaces = registeredNamespaces();
// The other languages load on demand in the app: here, all of them, to check them with the rest.
const others = await Promise.all(namespaces.map(async (namespace) => (await namespace.others?.()) ?? {}));
const allResources = (index: number) => ({ ...namespaces[index].resources, ...others[index] });
/** The locales translated by hand besides ja and en (pseudo is made from English). */
const handTranslated = supportedLocales.filter((locale) => !["ja", "en", "pseudo"].includes(locale));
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
        "%s uses only Japanese's keys, with the same {{variables}}",
        (_locale, resource) => {
          for (const [key, text] of leaves(resource as Tree)) {
            const source = ja.get(baseKey(key));
            expect(source, `${key} is not in ja`).toBeDefined();
            expect(variables(text), key).toEqual(variables(source ?? ""));
          }
        },
      );

      it.each(Object.entries(others[index]))(
        "%s translates the text, not only copies the English",
        (locale, resource) => {
          const en = new Map(leaves(namespace.resources.en as Tree));
          const english = (key: string) => en.get(key) ?? en.get(baseKey(key)) ?? "";
          const texts = leaves(resource as Tree);
          // One word may well be the same (Description, Gantt); a phrase left in English is not translated.
          const copied = texts.filter(
            ([key, text]) =>
              !keptInEnglish.has(`${namespace.name}.${key}`) && english(key).includes(" ") && text === english(key),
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

describe("API error messages", () => {
  const common = namespaces.findIndex((namespace) => namespace.name === "common");
  const codes = Object.keys(commonJa.apiErrors);

  it.each(handTranslated)("%s has a message for every API error code", (locale) => {
    const apiErrors = (others[common] as Record<string, { apiErrors?: Record<string, string> }>)[locale]?.apiErrors;
    expect(Object.keys(apiErrors ?? {}).sort()).toEqual([...codes].sort());
  });

  it("names only codes the server answers with", () => {
    const source = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
          ? source(join(dir, entry.name))
          : entry.name.endsWith(".ts")
            ? [readFileSync(join(dir, entry.name), "utf8")]
            : [],
      );
    const server = [...source("packages/core/src"), ...source("packages/cloudflare/src")].join("\n");
    // wiki_page_limit_reached comes with the wiki page limit (docs/limits.md), which may land on its own.
    const missing = codes.filter((code) => !server.includes(`"${code}"`) && code !== "wiki_page_limit_reached");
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

  it("is not written by hand", () => {
    for (const resources of others) expect(Object.keys(resources)).not.toContain("pseudo");
  });
});
