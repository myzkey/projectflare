import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { auditProject, type Exception } from "../scripts/i18n/audit.ts";
import { pluralCategories, selectableLocales } from "@/shared/i18n/locales";

const roots: string[] = [];
const directory = "apps/web/src/entities/example/i18n";
function write(root: string, file: string, value: string) {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, value);
}
function pathOf(locale: string) {
  return `${directory}/${locale === "ja" || locale === "en" ? locale : `locales/${locale.toLowerCase()}`}.ts`;
}
function dictionary(root: string, locale: string, value: Record<string, unknown>) {
  write(
    root,
    pathOf(locale),
    locale === "ja" || locale === "en"
      ? `export const ${locale} = ${JSON.stringify(value)} as const;`
      : `export default ${JSON.stringify(value)} as const;`,
  );
}
function fixture() {
  const root = mkdtempSync(join(tmpdir(), "projectflare-i18n-"));
  roots.push(root);
  write(
    root,
    `${directory}/index.ts`,
    `
import { ja } from "./ja";
import { en } from "./en";
export const exampleNs = defineNamespace("example", { ja, en }, import.meta.glob( "./locales/*.ts" ));`,
  );
  for (const locale of selectableLocales) {
    const value: Record<string, string> =
      locale === "ja"
        ? { title: "件名", greeting: "こんにちは {{name}}", count: "{{name}} の {{count}} 件" }
        : locale === "en"
          ? { title: "Title", greeting: "Hello there {{name}}", count: "{{name}}: {{count}} tasks" }
          : { title: "翻訳", greeting: "翻訳 {{name}}", count: "{{name}}: {{count}} 翻訳" };
    if (locale !== "ja")
      for (const form of pluralCategories[locale]) {
        if (form !== "other") value[`count_${form}`] = `${locale} {{name}} {{count}}`;
      }
    dictionary(root, locale, value);
  }
  return root;
}
function resource(root: string, locale: string) {
  const text = readFileSync(join(root, pathOf(locale)), "utf8");
  return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as Record<string, string>;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("i18n resource and UI validation", () => {
  it("discovers a namespace and checks every selectable locale without a server", () => {
    const report = auditProject(fixture());
    expect(report.locales).toEqual(selectableLocales);
    expect(report.namespaces).toBe(1);
    expect(report.sourceKeys).toBe(3);
    expect(report.findings).toEqual([]);
  });

  it("reports missing files even when the app could fall back to English", () => {
    const root = fixture();
    rmSync(join(root, pathOf("pt-BR")));
    const report = auditProject(root);
    expect(report.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "missing-file", locale: "pt-BR", file: pathOf("pt-BR") }),
        expect.objectContaining({ code: "missing-key", locale: "pt-BR", key: "title" }),
      ]),
    );
  });

  it("detects missing/extra/empty keys and missing plural categories", () => {
    const root = fixture();
    const pl = resource(root, "pl");
    delete pl.title;
    delete pl.count_few;
    pl.extra = "extra";
    pl.greeting = " ";
    dictionary(root, "pl", pl);
    const codes = auditProject(root).findings.map((finding) => finding.code);
    expect(codes).toEqual(expect.arrayContaining(["missing-key", "extra-key", "empty-value", "missing-plural"]));
  });

  it("allows a plural form to omit count, but keeps the other variables", () => {
    const root = fixture();
    const ar = resource(root, "ar");
    ar.count_one = "{{name}} واحد";
    dictionary(root, "ar", ar);
    expect(auditProject(root).errors).toBe(0);
    ar.count_one = "واحد";
    dictionary(root, "ar", ar);
    expect(auditProject(root).findings).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: "variable-mismatch", locale: "ar", key: "count_one" })]),
    );
  });

  it("recognizes formatted/escaped interpolation and diagnoses broken placeholders", () => {
    const root = fixture();
    const fr = resource(root, "fr");
    fr.greeting = "Bonjour {{- name, uppercase}}";
    dictionary(root, "fr", fr);
    expect(auditProject(root).errors).toBe(0);
    fr.greeting = "Bonjour {{name}";
    dictionary(root, "fr", fr);
    expect(auditProject(root).findings.map((finding) => finding.code)).toContain("invalid-placeholder");
  });

  it("accepts other as the base and explicit zero, but rejects invalid categories", () => {
    const root = fixture();
    const de = resource(root, "de");
    de.count_other = de.count;
    delete de.count;
    de.count_zero = "{{name}} keine";
    dictionary(root, "de", de);
    expect(auditProject(root).errors).toBe(0);
    de.count_two = "{{name}} zwei";
    dictionary(root, "de", de);
    expect(auditProject(root).findings.map((finding) => finding.code)).toContain("invalid-plural");
  });

  it("catches duplicate keys and refuses to silently skip dynamic resource values", () => {
    const root = fixture();
    write(
      root,
      pathOf("fr"),
      'export default {title:"x", title:"y", greeting: translate("hello"), count:"{{name}} {{count}}"};',
    );
    const report = auditProject(root);
    expect(report.findings.map((finding) => finding.code)).toEqual(
      expect.arrayContaining(["duplicate-key", "invalid-resource"]),
    );
  });

  it("detects unregistered dictionaries and missing runtime loaders", () => {
    const root = fixture();
    write(root, `${directory}/locales/xx.ts`, 'export default {title:"Other"};');
    const file = join(root, directory, "index.ts");
    writeFileSync(file, readFileSync(file, "utf8").replace('import.meta.glob( "./locales/*.ts" )', "{}"));
    expect(auditProject(root).findings.map((finding) => finding.code)).toEqual(
      expect.arrayContaining(["unregistered-resource", "missing-locale-loader"]),
    );
  });

  it("reports literal JSX text, accessible labels and fixed locales, without matching comments", () => {
    const root = fixture();
    write(
      root,
      "apps/web/src/example.tsx",
      `
// <div title="Comment">Not UI</div>
const unused = '<span title="Not JSX">String</span>';
const ui = <Panel aria-label="Workspace"><span>Hello</span>{ok ? "Yes" : t("no")}</Panel>;
const fixed = new Intl.DateTimeFormat("en");
const localized = new Intl.DateTimeFormat(locale);
`,
    );
    const report = auditProject(root);
    expect(
      report.findings
        .filter((finding) => finding.code === "hardcoded-ui")
        .map((finding) => finding.value)
        .sort(),
    ).toEqual(["Hello", "Workspace", "Yes"]);
    expect(report.findings.filter((finding) => finding.code === "fixed-locale")).toHaveLength(1);
    expect(report.errors).toBe(0);
  });

  it("finds untranslated phrases and only excludes exact, reasoned warnings", () => {
    const root = fixture();
    const fr = resource(root, "fr");
    fr.greeting = "Hello there {{name}}";
    dictionary(root, "fr", fr);
    expect(auditProject(root).findings.map((finding) => finding.code)).toContain("copied-english");
    const exception: Exception = {
      code: "copied-english",
      namespace: "example",
      key: "greeting",
      value: "Hello there {{name}}",
      reason: "An external field name in this fixture.",
    };
    expect(auditProject(root, [exception]).warnings).toBe(0);
    expect(auditProject(root, [{ ...exception, reason: "" }]).warnings).toBe(1);
    fr.greeting = "Hello there {{other}}";
    dictionary(root, "fr", fr);
    expect(
      auditProject(root, [{ code: "variable-mismatch", file: pathOf("fr"), reason: "Cannot ignore errors." }]).errors,
    ).toBeGreaterThan(0);
  });

  it("fails closed when no namespaces are found", () => {
    const root = mkdtempSync(join(tmpdir(), "projectflare-i18n-empty-"));
    roots.push(root);
    expect(auditProject(root).findings.map((finding) => finding.code)).toContain("no-namespaces");
  });

  it("offers JSON output and distinguishes invalid CLI arguments", () => {
    const script = resolve("scripts/i18n/validate.ts");
    const output = execFileSync(process.execPath, [script, "--json", "--strict"], { encoding: "utf8", cwd: tmpdir() });
    expect(JSON.parse(output)).toMatchObject({ errors: 0, warnings: 0 });
    expect(JSON.parse(output).namespaces).toBeGreaterThan(0);
    expect(spawnSync(process.execPath, [script, "--unknown"]).status).toBe(2);
  });
});
