import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, copyFileSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { analyzeTranslationUsage, type UsageReport } from "../scripts/i18n/usage-analysis.ts";
import { assessUsage } from "../scripts/i18n/usage-policy.ts";

const roots: string[] = [];
function write(root: string, path: string, content: string) {
  const file = join(root, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}
function fixture(body: string, extra: Record<string, string> = {}) {
  const root = mkdtempSync(join(tmpdir(), "projectflare-i18n-usage-"));
  roots.push(root);
  write(
    root,
    "tsconfig.json",
    JSON.stringify({
      compilerOptions: {
        strict: true,
        target: "ES2022",
        module: "ESNext",
        moduleResolution: "Bundler",
        noEmit: true,
        types: [],
        paths: { "@/*": ["./apps/web/src/*"] },
      },
      include: ["apps/web/src/**/*.ts", "apps/web/src/**/*.tsx"],
    }),
  );
  write(
    root,
    "apps/web/src/shared/i18n/index.ts",
    `
export type TranslationKey<T> = {[K in keyof T & string]: T[K] extends string ? K : \u0060\u0024{K}.\u0024{TranslationKey<T[K]>}\u0060}[keyof T & string];
export type Translate<T> = <K extends TranslationKey<T>>(key: K) => string;
export type Namespace<T> = {name: string; resources: {ja:T}};
export declare function defineNamespace<T>(name: string, resources: {ja:T}): Namespace<T>;
export declare function useAppTranslation<T>(namespace: Namespace<T>): {t:Translate<T>};
`,
  );
  write(
    root,
    "apps/web/src/entities/example/i18n/ja.ts",
    'export const exampleJa = {title:"件名", unused:"未使用", field:{name:"名前", description:"説明"}, errors:{failed:"失敗", denied:"拒否"}} as const;',
  );
  write(
    root,
    "apps/web/src/entities/example/i18n/index.ts",
    'import {defineNamespace} from "@/shared/i18n"; import {exampleJa} from "./ja"; export const exampleNs=defineNamespace("example",{ja:exampleJa});',
  );
  write(root, "apps/web/src/entities/example/index.ts", 'export {exampleNs} from "./i18n";');
  write(
    root,
    "apps/web/src/consumer.ts",
    `import {useAppTranslation} from "@/shared/i18n"; import {exampleNs} from "@/entities/example";\n${body}`,
  );
  for (const [file, content] of Object.entries(extra)) write(root, file, content);
  return root;
}
const status = (report: UsageReport, key: string, namespace = "example") =>
  report.keys.find((item) => item.namespace === namespace && item.key === key)?.status;
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("translation usage through typed adapters", () => {
  it("resolves aliased imports, barrel exports and renamed translators", () => {
    const root = fixture(
      'import {useAppTranslation as useText} from "@/shared/i18n"; import {exampleNs as ns} from "@/entities/example"; function view(){const {t: text}=useText(ns);const renamed=text;return renamed("title");}',
    );
    const report = analyzeTranslationUsage(root);
    expect(status(report, "title")).toBe("referenced");
    expect(status(report, "unused")).toBe("unreferenced");
    expect(report.keys.find((key) => key.key === "title")?.references[0]).toMatchObject({
      file: "apps/web/src/consumer.ts",
      expression: 'renamed("title")',
    });
  });

  it("expands narrowed literal unions, template unions and conditional expressions", () => {
    const root = fixture(
      'function view(){const {t}=useAppTranslation(exampleNs); for(const key of ["name","description"] as const)t(`field.${key}`);const yes=Boolean(Date.now());return t(yes?"title":"unused");}',
    );
    const report = analyzeTranslationUsage(root);
    for (const key of ["field.name", "field.description", "title", "unused"])
      expect(status(report, key), key).toBe("referenced");
    expect(report.unknown).toBe(0);
  });

  it("uses inferred return types of error-key helpers", () => {
    const root = fixture(
      'function message(yes:boolean):"errors.failed"|"errors.denied"{return yes?"errors.failed":"errors.denied";} function view(){const {t}=useAppTranslation(exampleNs);return t(message(true));}',
    );
    const report = analyzeTranslationUsage(root);
    expect(status(report, "errors.failed")).toBe("referenced");
    expect(status(report, "errors.denied")).toBe("referenced");
    expect(status(report, "unused")).toBe("unreferenced");
  });

  it("follows typed callback aliases and translators passed into plain helpers", () => {
    const root = fixture(
      'import {plain,typed} from "./helper"; function view(){const {t}=useAppTranslation(exampleNs);return plain(t as unknown as (key:string)=>string)+typed(t);}',
      {
        "apps/web/src/helper.ts":
          'import type {Translate} from "@/shared/i18n";import {exampleJa} from "@/entities/example/i18n/ja";type T=Translate<typeof exampleJa>;export function plain(fn:(key:string)=>string){const renamed=fn;return renamed("field.name");}export function typed(t:T){return t("title");}',
      },
    );
    const report = analyzeTranslationUsage(root);
    expect(status(report, "field.name")).toBe("referenced");
    expect(status(report, "title")).toBe("referenced");
    expect(status(report, "unused")).toBe("unreferenced");
    expect(report.unknown).toBe(0);
  });

  it("does not count unrelated functions or comments as key references", () => {
    const root = fixture(
      'function view(){const {t}=useAppTranslation(exampleNs); function nested(t:(key:string)=>string){return t("unused");} /* t("field.name") */ return t("title");}',
    );
    const report = analyzeTranslationUsage(root);
    expect(status(report, "title")).toBe("referenced");
    expect(status(report, "unused")).toBe("unreferenced");
    expect(status(report, "field.name")).toBe("unreferenced");
  });

  it("separates identical key names in different namespaces", () => {
    const root = fixture(
      'import {secondNs} from "./entities/second/i18n";function view(){const {t}=useAppTranslation(secondNs);return t("title");}',
      {
        "apps/web/src/entities/second/i18n/ja.ts": 'export const secondJa={title:"別の題名"} as const;',
        "apps/web/src/entities/second/i18n/index.ts":
          'import{defineNamespace}from"@/shared/i18n";import{secondJa}from"./ja";export const secondNs=defineNamespace("second",{ja:secondJa});',
      },
    );
    const report = analyzeTranslationUsage(root);
    expect(status(report, "title")).toBe("unreferenced");
    expect(status(report, "title", "second")).toBe("referenced");
  });

  it("keeps unresolved dynamic prefixes unknown rather than calling them unused", () => {
    const root = fixture(
      "function view(key:string){const {t}=useAppTranslation(exampleNs);return t(`field.${key}` as any);}",
    );
    const report = analyzeTranslationUsage(root);
    expect(status(report, "field.name")).toBe("unknown");
    expect(status(report, "field.description")).toBe("unknown");
    // The syntax still gives a bounded prefix even when the cast widens the key.
    expect(status(report, "unused")).toBe("unreferenced");
  });

  it("treats translators passed into declarations without bodies as unknown", () => {
    const root = fixture(
      "declare function outside(fn:(key:string)=>string):void; function view(){const {t}=useAppTranslation(exampleNs);outside(t as unknown as (key:string)=>string);}",
    );
    const report = analyzeTranslationUsage(root);
    expect(report.unknown).toBe(6);
    expect(report.unreferenced).toBe(0);
  });

  it("reports adapter bypasses including aliased imports and dynamic loading", () => {
    const root = fixture('import{useTranslation as raw}from"react-i18next";void raw;void import("i18next");', {
      "apps/web/src/shims.d.ts":
        'declare module "react-i18next"{export function useTranslation():unknown;}declare module "i18next"{export const marker:string;}',
    });
    const report = analyzeTranslationUsage(root);
    expect(report.diagnostics.map((item) => item.code)).toEqual([
      "translation-adapter-bypass",
      "translation-adapter-bypass",
    ]);
  });

  it("fails closed on compiler errors instead of reporting a misleading empty use set", () => {
    expect(() => analyzeTranslationUsage(fixture('const broken: number = "text";'))).toThrow(/TypeScript reported/);
  });

  it("keeps known cleanup work visible and rejects newly unreferenced or obsolete entries", () => {
    const report = analyzeTranslationUsage(
      fixture('function view(){const {t}=useAppTranslation(exampleNs);return t("title");}'),
    );
    const keys = report.keys.filter((key) => key.status === "unreferenced").map((key) => `${key.namespace}.${key.key}`);
    expect(assessUsage(report, { reason: "Known cleanup", keys }).strictFailure).toBe(false);
    expect(assessUsage(report, { reason: "Known cleanup", keys: keys.slice(1) }).newUnreferenced).toHaveLength(1);
    expect(assessUsage(report, { reason: "Known cleanup", keys: [...keys, "example.title"] }).obsoleteBaseline).toEqual(
      ["example.title"],
    );
    expect(() => assessUsage(report, { reason: "", keys })).toThrow(/Usage baseline/);
  });

  it("keeps ambiguous translators unknown after a mutable alias changes namespaces", () => {
    const root = fixture(
      'import {secondNs} from "./entities/second/i18n";function view(){const {t}=useAppTranslation(exampleNs);const {t:second}=useAppTranslation(secondNs);let alias=t;alias=second;return alias("title");}',
      {
        "apps/web/src/entities/second/i18n/ja.ts":
          'export const secondJa={title:"別の題名", unused:"別の未使用",field:{name:"別名",description:"別説明"},errors:{failed:"別失敗",denied:"別拒否"}} as const;',
        "apps/web/src/entities/second/i18n/index.ts":
          'import{defineNamespace}from"@/shared/i18n";import{secondJa}from"./ja";export const secondNs=defineNamespace("second",{ja:secondJa});',
      },
    );
    const report = analyzeTranslationUsage(root);
    expect(status(report, "title")).toBe("unknown");
    expect(status(report, "title", "second")).toBe("unknown");
  });

  it("does not label object-wrapped translator escapes as unused", () => {
    const root = fixture(
      "declare function outside(value:unknown):void;function view(){const {t}=useAppTranslation(exampleNs);outside({translate:t});}",
    );
    const report = analyzeTranslationUsage(root);
    expect(report.unknown).toBe(6);
    expect(report.unreferenced).toBe(0);
  });

  it("allows the provider only at the application composition root", () => {
    const root = fixture("", {
      "apps/web/src/shims.d.ts": 'declare module "react-i18next"{export const I18nextProvider:unknown;}',
      "apps/web/src/app/app.tsx": 'import{I18nextProvider}from"react-i18next";void I18nextProvider;',
    });
    expect(analyzeTranslationUsage(root).diagnostics).toEqual([]);
  });

  it("requires review when a dynamic use cannot be resolved", () => {
    const report = analyzeTranslationUsage(
      fixture(
        "declare function outside(fn:(key:string)=>string):void;function view(){const {t}=useAppTranslation(exampleNs);outside(t as unknown as (key:string)=>string);}",
      ),
    );
    expect(assessUsage(report, { reason: "No known unused keys", keys: [] }).strictFailure).toBe(true);
  });

  it("runs the JSON CLI against an isolated typed project without a server", () => {
    const root = fixture(
      'function view(){const {t}=useAppTranslation(exampleNs);t("title");t("unused");t("field.name");t("field.description");t("errors.failed");t("errors.denied");}',
    );
    mkdirSync(join(root, "scripts/i18n"), { recursive: true });
    for (const file of ["usage.ts", "usage-analysis.ts", "usage-policy.ts"])
      copyFileSync(resolve("scripts/i18n", file), join(root, "scripts/i18n", file));
    write(
      root,
      "scripts/i18n/usage-baseline.json",
      JSON.stringify({ reason: "No legacy keys in the fixture", keys: [] }),
    );
    symlinkSync(resolve("node_modules"), join(root, "node_modules"), "junction");
    const script = join(root, "scripts/i18n/usage.ts");
    const report = JSON.parse(
      execFileSync(process.execPath, [script, "--json", "--strict"], {
        encoding: "utf8",
        cwd: tmpdir(),
        timeout: 10000,
      }),
    );
    expect(report).toMatchObject({ namespaces: 1, referenced: 6, unreferenced: 0, unknown: 0 });
    expect(report.assessment.strictFailure).toBe(false);
    expect(report.keys.find((key: { key: string }) => key.key === "field.description").references).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ file: "apps/web/src/consumer.ts", expression: 't("field.description")' }),
      ]),
    );
    expect(spawnSync(process.execPath, [script, "--invalid"]).status).toBe(2);
  });
});
