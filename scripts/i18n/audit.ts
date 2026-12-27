import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { parseSync, visitorKeys, type Node, type Expression, type Program } from "oxc-parser";
import { pluralCategories, selectableLocales } from "../../apps/web/src/shared/i18n/locales.ts";

type Finding = {
  severity: "error" | "warning";
  code: string;
  file: string;
  line: number;
  namespace?: string;
  locale?: string;
  key?: string;
  value?: string;
  message: string;
};
export type Exception = {
  code: string;
  file?: string;
  namespace?: string;
  key?: string;
  locale?: string;
  value?: string;
  reason: string;
};
type Text = { value: string; line: number };
type Resource = Map<string, Text>;
type Source = { file: string; text: string; program: Program };
type Catalog = { name: string; directory: string; index: Source; resources: Map<string, Resource> };
export type AuditReport = {
  locales: string[];
  namespaces: number;
  sourceKeys: number;
  filesScanned: number;
  errors: number;
  warnings: number;
  ignored: number;
  findings: Finding[];
};
const suffix = /_(zero|one|two|few|many|other)$/;
const baseKey = (key: string) => key.replace(suffix, "");
const placeholder = /\{\{\s*-?\s*([\w.]+)(?:\s*,[^{}]+)?\s*\}\}/g;
const variables = (value: string) => [...new Set([...value.matchAll(placeholder)].map((match) => match[1]))].sort();
const variableWords = (value: string) => value.replace(placeholder, " ");
const letters = (value: string) => /\p{L}/u.test(value);
const latinScript = new Set(["de", "es-419", "es-ES", "eu", "fr", "id", "nb", "pl", "pt-BR"]);
const visibleProps = new Set([
  "label",
  "title",
  "placeholder",
  "aria-label",
  "aria-description",
  "alt",
  "description",
  "caption",
  "help",
  "emptyText",
]);

function walk(node: Node, visit: (node: Node) => void) {
  visit(node);
  for (const key of visitorKeys[node.type] ?? []) {
    const child = (node as unknown as Record<string, unknown>)[key];
    if (Array.isArray(child)) {
      for (const item of child) if (item && typeof item === "object" && "type" in item) walk(item as Node, visit);
    } else if (child && typeof child === "object" && "type" in child) walk(child as Node, visit);
  }
}
/** UI source; not the component catalogue (stories, and apps/web's shared/storybook), which does not ship. */
function filesIn(directory: string): string[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory()
        ? entry.name === "storybook"
          ? []
          : filesIn(join(directory, entry.name))
        : /\.tsx?$/.test(entry.name) && !entry.name.endsWith(".stories.tsx")
          ? [join(directory, entry.name)]
          : [],
    )
    .sort();
}
function unwrap(node: Expression): Expression {
  return node.type === "TSAsExpression" || node.type === "TSSatisfiesExpression" || node.type === "TSNonNullExpression"
    ? unwrap(node.expression)
    : node;
}
function literal(node: Expression | null | undefined): string | undefined {
  if (!node) return undefined;
  node = unwrap(node);
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (node.type === "TemplateLiteral" && node.expressions.length === 0)
    return node.quasis[0]?.value.cooked ?? undefined;
  return undefined;
}
function propertyName(node: Node): string | undefined {
  if (node.type === "Identifier" || node.type === "JSXIdentifier") return node.name;
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  return undefined;
}

/** Parses dictionaries and UI source without executing translation files or mounting UI components. */
export function auditProject(root: string, exceptions: Exception[] = []): AuditReport {
  root = resolve(root);
  const findings: Finding[] = [];
  const sources = new Map<string, Source>();
  const appFiles = filesIn(join(root, "apps/web/src"));
  const uiFiles = filesIn(join(root, "packages/ui/src"));
  const lineAt = (source: Source, position: number) => source.text.slice(0, position).split("\n").length;
  const add = (source: Source, node: Node | undefined, finding: Omit<Finding, "file" | "line">) =>
    findings.push({
      ...finding,
      file: relative(root, source.file).replaceAll("\\", "/"),
      line: node ? lineAt(source, node.start) : 1,
    });
  function sourceOf(file: string): Source {
    const previous = sources.get(file);
    if (previous) return previous;
    const text = readFileSync(file, "utf8");
    const parsed = parseSync(file, text);
    const source = { file, text, program: parsed.program };
    sources.set(file, source);
    for (const error of parsed.errors) {
      findings.push({
        severity: "error",
        code: "parse-error",
        file: relative(root, file),
        line: 1,
        message: error.message,
      });
    }
    return source;
  }
  function resourceOf(file: string, exportName: string, namespace: string, locale: string): Resource {
    const resource: Resource = new Map();
    if (!existsSync(file)) {
      findings.push({
        severity: "error",
        code: "missing-file",
        file: relative(root, file),
        line: 1,
        namespace,
        locale,
        message: "Translation file is missing.",
      });
      return resource;
    }
    const source = sourceOf(file);
    const bindings = new Map<string, Expression>();
    let exported: Expression | undefined;
    for (const statement of source.program.body) {
      const declaration = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
      if (declaration?.type === "VariableDeclaration") {
        for (const variable of declaration.declarations) {
          if (variable.id.type !== "Identifier" || !variable.init) continue;
          bindings.set(variable.id.name, variable.init);
          if (statement.type === "ExportNamedDeclaration" && variable.id.name === exportName) exported = variable.init;
        }
      }
      if (statement.type === "ExportDefaultDeclaration" && exportName === "default") {
        if (statement.declaration.type === "Identifier") exported = bindings.get(statement.declaration.name);
        else if (
          statement.declaration.type !== "FunctionDeclaration" &&
          statement.declaration.type !== "ClassDeclaration" &&
          statement.declaration.type !== "TSInterfaceDeclaration"
        )
          exported = statement.declaration;
      }
    }
    if (!exported) {
      add(source, undefined, {
        severity: "error",
        code: "invalid-resource",
        namespace,
        locale,
        message: `Cannot find the literal export ${exportName}.`,
      });
      return resource;
    }
    function flatten(expression: Expression, prefix = "") {
      const node = unwrap(expression);
      if (node.type !== "ObjectExpression") {
        add(source, node, {
          severity: "error",
          code: "invalid-resource",
          namespace,
          locale,
          key: prefix,
          message: "Expected a literal object. Dynamic resources must be reviewed and supported explicitly.",
        });
        return;
      }
      const names = new Set<string>();
      for (const property of node.properties) {
        const name = property.type === "Property" && !property.computed ? propertyName(property.key) : undefined;
        if (property.type !== "Property" || !name || property.method || property.kind !== "init") {
          add(source, property, {
            severity: "error",
            code: "invalid-resource",
            namespace,
            locale,
            key: prefix,
            message: "Expected a named property; spreads, computed keys and methods are not supported.",
          });
          continue;
        }
        const key = prefix ? `${prefix}.${name}` : name;
        if (names.has(name))
          add(source, property, {
            severity: "error",
            code: "duplicate-key",
            namespace,
            locale,
            key,
            message: "This property overwrites an earlier translation.",
          });
        names.add(name);
        const value = literal(property.value as Expression);
        if (value !== undefined) {
          resource.set(key, { value, line: lineAt(source, property.start) });
          if (!value.trim())
            add(source, property, {
              severity: "error",
              code: "empty-value",
              namespace,
              locale,
              key,
              message: "Translation is empty or whitespace.",
            });
          if (/\{\{|\}\}/.test(value.replace(placeholder, "")))
            add(source, property, {
              severity: "error",
              code: "invalid-placeholder",
              namespace,
              locale,
              key,
              message: "Malformed interpolation placeholder.",
            });
        } else flatten(property.value as Expression, key);
      }
    }
    flatten(exported);
    return resource;
  }

  const catalogs: Catalog[] = [];
  const usedResources = new Set<string>();
  const names = new Set<string>();
  for (const file of appFiles.filter(
    (file) => file.endsWith(`${join("i18n", "index.ts")}`) || file.endsWith(`${join("i18n", "common", "index.ts")}`),
  )) {
    const index = sourceOf(file);
    const imports = new Map<string, { file: string; name: string }>();
    for (const statement of index.program.body) {
      if (statement.type !== "ImportDeclaration" || !statement.source.value.startsWith(".")) continue;
      for (const specifier of statement.specifiers) {
        if (specifier.type === "ImportSpecifier")
          imports.set(specifier.local.name, {
            file: resolve(dirname(file), `${statement.source.value}.ts`),
            name: propertyName(specifier.imported) ?? "",
          });
      }
    }
    walk(index.program, (node) => {
      if (node.type !== "CallExpression" || node.callee.type !== "Identifier" || node.callee.name !== "defineNamespace")
        return;
      const nameArg = node.arguments[0];
      const resourceArg = node.arguments[1];
      const name = nameArg && nameArg.type !== "SpreadElement" ? literal(nameArg) : undefined;
      if (!name || resourceArg?.type !== "ObjectExpression") {
        add(index, node, {
          severity: "error",
          code: "invalid-namespace",
          message: "Expected defineNamespace with a literal name and ja/en resources.",
        });
        return;
      }
      if (names.has(name))
        add(index, node, {
          severity: "error",
          code: "duplicate-namespace",
          namespace: name,
          message: "Namespace is declared more than once.",
        });
      names.add(name);
      const catalog: Catalog = { name, directory: dirname(file), index, resources: new Map() };
      for (const locale of selectableLocales) {
        const property = resourceArg.properties.find(
          (property) => property.type === "Property" && propertyName(property.key) === locale,
        );
        const imported =
          property?.type === "Property" && property.value.type === "Identifier"
            ? imports.get(property.value.name)
            : undefined;
        const resourceFile =
          locale === "ja" || locale === "en"
            ? imported?.file
            : join(catalog.directory, "locales", `${locale.toLowerCase()}.ts`);
        if (!resourceFile) {
          add(index, node, {
            severity: "error",
            code: "invalid-namespace",
            namespace: name,
            locale,
            message: "Expected an imported ja/en dictionary.",
          });
          continue;
        }
        usedResources.add(resourceFile);
        catalog.resources.set(locale, resourceOf(resourceFile, imported?.name ?? "default", name, locale));
      }
      // Other locales must be wired into the actual runtime, not merely have files on disk.
      const loader = node.arguments[2];
      const runtimeLoader =
        loader?.type === "CallExpression" &&
        loader.callee.type === "MemberExpression" &&
        loader.callee.object.type === "MetaProperty" &&
        loader.callee.object.meta.name === "import" &&
        propertyName(loader.callee.property) === "glob" &&
        loader.arguments[0]?.type === "Literal" &&
        loader.arguments[0].value === "./locales/*.ts";
      if (!runtimeLoader)
        add(index, node, {
          severity: "error",
          code: "missing-locale-loader",
          namespace: name,
          message: 'Expected import.meta.glob("./locales/*.ts") so translations load in the app.',
        });
      catalogs.push(catalog);
    });
  }
  if (!catalogs.length)
    findings.push({
      severity: "error",
      code: "no-namespaces",
      file: "apps/web/src",
      line: 1,
      message: "No translation namespaces discovered.",
    });
  for (const file of appFiles) {
    if (
      (/[/\\]i18n[/\\](?:.*[/\\])?locales[/\\][^/\\]+\.ts$/.test(file) ||
        /[/\\]i18n[/\\](?:common[/\\])?(?:ja|en)\.ts$/.test(file)) &&
      !usedResources.has(file)
    ) {
      const source = sourceOf(file);
      add(source, undefined, {
        severity: "error",
        code: "unregistered-resource",
        message: "Dictionary is not covered by a discovered namespace/selectable locale.",
      });
    }
  }
  for (const catalog of catalogs) {
    const ja = catalog.resources.get("ja") ?? new Map<string, Text>();
    const en = catalog.resources.get("en") ?? new Map<string, Text>();
    for (const locale of selectableLocales) {
      const resource = catalog.resources.get(locale) ?? new Map<string, Text>();
      const file =
        locale === "ja" || locale === "en"
          ? catalog.index.file.replace(/index\.ts$/, `${locale}.ts`)
          : join(catalog.directory, "locales", `${locale.toLowerCase()}.ts`);
      const issue = (severity: Finding["severity"], code: string, key: string, message: string) =>
        findings.push({
          severity,
          code,
          file: relative(root, file),
          line: resource.get(key)?.line ?? 1,
          namespace: catalog.name,
          locale,
          key,
          value: resource.get(key)?.value,
          message,
        });
      for (const key of ja.keys()) {
        if (!resource.has(key) && !resource.has(`${key}_other`))
          issue("error", "missing-key", key, "Translation is missing (English fallback would hide it).");
        // Same contract as the existing runtime resource tests: English marks count-sensitive keys.
        const plural = [...en.keys()].some((other) => other !== key && baseKey(other) === key);
        if (plural)
          for (const form of pluralCategories[locale]) {
            if (form !== "other" && !resource.has(`${key}_${form}`))
              issue("error", "missing-plural", `${key}_${form}`, `Required ${locale} plural form is missing.`);
          }
      }
      for (const [key, text] of resource) {
        const base = ja.has(key) ? key : baseKey(key);
        const source = ja.get(base);
        if (!source) {
          issue("error", "extra-key", key, "Key is not defined in Japanese.");
          continue;
        }
        const plural = key !== base ? key.match(suffix)?.[1] : undefined;
        if (plural && plural !== "zero" && !(pluralCategories[locale] as readonly string[]).includes(plural))
          issue("error", "invalid-plural", key, `Plural category ${plural} is not used by ${locale}.`);
        const expected = variables(source.value).filter((name) => !plural || name !== "count");
        const actual = variables(text.value).filter((name) => !plural || name !== "count");
        if (actual.join() !== expected.join())
          issue(
            "error",
            "variable-mismatch",
            key,
            `Expected {{${expected.join("}}, {{")}}}; found {{${actual.join("}}, {{")}}.`,
          );
        const english = en.get(key)?.value ?? en.get(base)?.value;
        if (
          locale !== "ja" &&
          locale !== "en" &&
          english === text.value &&
          variableWords(english).split(/\s+/).filter(letters).length > 1
        )
          issue(
            "warning",
            "copied-english",
            key,
            "Matches an English phrase; confirm that leaving it untranslated is intentional.",
          );
        if (
          locale !== "ja" &&
          text.value === source.value &&
          /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(variableWords(text.value))
        )
          issue("warning", "copied-japanese", key, "Matches Japanese source text containing kana.");
        if (latinScript.has(locale) && english && /^\p{Lu}/u.test(english) && /^\p{Ll}/u.test(text.value))
          issue("warning", "capitalization", key, "Starts lowercase where the English label starts uppercase.");
      }
    }
  }

  for (const file of [...appFiles, ...uiFiles]) {
    if (
      file.includes(`${join("src", "shared", "i18n")}`) ||
      file.includes(`${join("i18n", "locales")}`) ||
      /[/\\]i18n[/\\](?:ja|en|index)\.ts$/.test(file)
    )
      continue;
    const source = sourceOf(file);
    const hardcoded = (node: Node, value: string) => {
      value = value.replace(/\s+/g, " ").trim();
      if (letters(value))
        add(source, node, {
          severity: "warning",
          code: "hardcoded-ui",
          value,
          message: "Visible UI text is a literal; review whether it needs translation.",
        });
    };
    function visibleLiteral(node: Expression, at: Node) {
      node = unwrap(node);
      const value = literal(node);
      if (value !== undefined) hardcoded(at, value);
      else if (node.type === "ConditionalExpression") {
        visibleLiteral(node.consequent, at);
        visibleLiteral(node.alternate, at);
      } else if (node.type === "LogicalExpression") {
        visibleLiteral(node.left, at);
        visibleLiteral(node.right, at);
      } else if (node.type === "TemplateLiteral")
        hardcoded(at, node.quasis.map((part) => part.value.cooked ?? "").join("${…}"));
    }
    walk(source.program, (node) => {
      if (node.type === "JSXText") hardcoded(node, node.value);
      if (node.type === "JSXAttribute" && visibleProps.has(propertyName(node.name) ?? "") && node.value) {
        if (node.value.type === "Literal") hardcoded(node, String(node.value.value));
        else if (node.value.type === "JSXExpressionContainer" && node.value.expression.type !== "JSXEmptyExpression")
          visibleLiteral(node.value.expression, node);
      }
      // JSXExpressionContainers used as children, excluding attributes handled above.
      if (node.type === "JSXElement" || node.type === "JSXFragment")
        for (const child of node.children) {
          if (child.type === "JSXExpressionContainer" && child.expression.type !== "JSXEmptyExpression")
            visibleLiteral(child.expression, child);
        }
      if (
        node.type === "NewExpression" &&
        node.callee.type === "MemberExpression" &&
        node.callee.object.type === "Identifier" &&
        node.callee.object.name === "Intl"
      ) {
        const first = node.arguments[0];
        const value = first && first.type !== "SpreadElement" ? literal(first) : undefined;
        if (value !== undefined)
          add(source, node, {
            severity: "warning",
            code: "fixed-locale",
            value,
            message:
              "Intl locale is fixed; check whether this is a machine format/fallback or should use the selected language.",
          });
      }
    });
  }
  let ignored = 0;
  const active = findings
    .filter((finding) => {
      const exception = exceptions.find(
        (exception) =>
          exception.reason.trim() &&
          exception.code === finding.code &&
          (exception.file === undefined || exception.file === finding.file) &&
          ["namespace", "key", "locale", "value"].every(
            (field) =>
              exception[field as keyof Exception] === undefined ||
              exception[field as keyof Exception] === finding[field as keyof Finding],
          ),
      );
      if (exception && finding.severity === "warning") {
        ignored++;
        return false;
      }
      return true;
    })
    .sort(
      (a, b) =>
        a.file.localeCompare(b.file) ||
        a.line - b.line ||
        (a.key ?? "").localeCompare(b.key ?? "") ||
        a.code.localeCompare(b.code),
    );
  return {
    locales: [...selectableLocales],
    namespaces: catalogs.length,
    sourceKeys: catalogs.reduce((sum, catalog) => sum + (catalog.resources.get("ja")?.size ?? 0), 0),
    filesScanned: sources.size,
    errors: active.filter((finding) => finding.severity === "error").length,
    warnings: active.filter((finding) => finding.severity === "warning").length,
    ignored,
    findings: active,
  };
}
