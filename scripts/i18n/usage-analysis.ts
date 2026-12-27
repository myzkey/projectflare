import { relative, resolve } from "node:path";
import { API, SignatureKind, type Checker, type Project, type Type } from "typescript/unstable/sync";
import {
  SyntaxKind,
  isAsExpression,
  isSatisfiesExpression,
  isParenthesizedExpression,
  isNonNullExpression,
  isCallExpression,
  isStringLiteral,
  isVariableDeclaration,
  isIdentifier,
  isImportDeclaration,
  isExportDeclaration,
  isNamedImports,
  isBinaryExpression,
  isConditionalExpression,
  isTemplateExpression,
  isObjectLiteralExpression,
  isPropertyAssignment,
  isShorthandPropertyAssignment,
  isArrayLiteralExpression,
  isSpreadAssignment,
  isSpreadElement,
  type Node,
  type Expression,
  type CallExpression,
  type SourceFile,
} from "typescript/unstable/ast";

type UsageLocation = { file: string; line: number; expression: string };
type UsageKey = {
  namespace: string;
  key: string;
  file: string;
  line: number;
  status: "referenced" | "unreferenced" | "unknown";
  references: UsageLocation[];
};
type UsageDiagnostic = UsageLocation & { code: string; message: string };
export type UsageReport = {
  namespaces: number;
  keys: UsageKey[];
  referenced: number;
  unreferenced: number;
  unknown: number;
  diagnostics: UsageDiagnostic[];
};
type Catalog = { name: string; typeId: number; keys: UsageKey[] };
const slash = (path: string) => path.replaceAll("\\", "/");
function walk(node: Node, visit: (node: Node) => void) {
  visit(node);
  node.forEachChild((child) => {
    walk(child, visit);
  });
}
function bare(node: Expression): Expression {
  if (
    isAsExpression(node) ||
    isSatisfiesExpression(node) ||
    isParenthesizedExpression(node) ||
    isNonNullExpression(node)
  )
    return bare(node.expression);
  return node;
}
function constraint(type: Type | undefined, checker: Checker): Type | undefined {
  return type?.isTypeParameter() ? checker.getConstraintOfTypeParameter(type) : type;
}
/** Finite literal unions include narrowed variables, conditional expressions and template-literal unions. */
function literalValues(type: Type | undefined): string[] | undefined {
  if (type?.isStringLiteralType()) return [type.value];
  if (!type?.isUnionType()) return undefined;
  const parts = type.getTypes().map(literalValues);
  return parts.every((part) => part !== undefined) ? parts.flat() : undefined;
}

/** Static references, not runtime coverage or proof of application-route reachability. */
export function analyzeTranslationUsage(root: string): UsageReport {
  root = resolve(root);
  const api = new API({ cwd: root });
  try {
    const config = resolve(root, "tsconfig.json");
    const snapshot = api.updateSnapshot({ openProjects: [config] });
    try {
      const project = snapshot.getProject(config);
      if (!project) throw new Error(`Cannot load ${config}`);
      return analyzeProject(root, project);
    } finally {
      snapshot.dispose();
    }
  } finally {
    api.close();
  }
}

function analyzeProject(root: string, project: Project): UsageReport {
  const checker = project.checker;
  const compilerErrors = [
    ...project.program.getConfigFileParsingDiagnostics(),
    ...project.program.getSyntacticDiagnostics(),
    ...project.program.getSemanticDiagnostics(),
  ];
  if (compilerErrors.length)
    throw new Error(
      `TypeScript reported ${compilerErrors.length} error(s); fix the types before analyzing references.`,
    );
  const appRoot = slash(resolve(root, "apps/web/src")) + "/";
  const adapterRoot = appRoot + "shared/i18n/";
  const consumerRoots = [
    appRoot,
    slash(resolve(root, "packages/ui/src")) + "/",
    slash(resolve(root, "packages/admin/src")) + "/",
  ];
  // The component catalogue (stories and its providers in shared/storybook) does not ship: plain English is fine there.
  const catalogueOnly = (file: string) =>
    file.endsWith(".stories.tsx") || file.startsWith(appRoot + "shared/storybook/");
  const files = project.program
    .getSourceFileNames()
    .filter(
      (file) =>
        consumerRoots.some((directory) => slash(file).startsWith(directory)) &&
        !file.endsWith(".d.ts") &&
        !catalogueOnly(slash(file)),
    );
  const sources = files
    .map((file) => project.program.getSourceFile(file))
    .filter((file): file is SourceFile => file !== undefined);
  const catalogs: Catalog[] = [];
  const diagnostics: UsageDiagnostic[] = [];
  const location = (node: Node): UsageLocation => {
    const source = node.getSourceFile();
    return {
      file: slash(relative(root, source.fileName)),
      line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
      expression: node.getText(source),
    };
  };
  const diagnostic = (node: Node, code: string, message: string) =>
    diagnostics.push({ ...location(node), code, message });
  function dictionary(type: Type, namespace: string, prefix = ""): UsageKey[] {
    return checker.getPropertiesOfType(type).flatMap((symbol) => {
      const value = checker.getTypeOfSymbol(symbol);
      const declaration = symbol.valueDeclaration?.resolve(project);
      if (!value || !declaration) throw new Error(`Cannot resolve ${namespace}.${prefix}${symbol.name}`);
      const key = `${prefix}${symbol.name}`;
      if (value.isStringLiteralType()) {
        const definition = location(declaration);
        return [
          {
            namespace,
            key,
            file: definition.file,
            line: definition.line,
            status: "unreferenced" as const,
            references: [],
          },
        ];
      }
      if (!value.isObjectType()) throw new Error(`Expected a literal dictionary at ${namespace}.${key}`);
      return dictionary(value, namespace, `${key}.`);
    });
  }
  for (const source of sources.filter((source) => /\/i18n\/(?:common\/)?index\.ts$/.test(slash(source.fileName)))) {
    walk(source, (node) => {
      if (!isCallExpression(node) || node.expression.getText(source) !== "defineNamespace") return;
      const [name, resources] = node.arguments;
      if (!name || !isStringLiteral(name) || !resources) throw new Error(`Unsupported namespace at ${source.fileName}`);
      const resourceType = checker.getTypeAtLocation(resources);
      const ja = resourceType && checker.getPropertyOfType(resourceType, "ja");
      const type = ja && checker.getTypeOfSymbol(ja);
      if (!type || type.isErrorType()) throw new Error(`Cannot resolve the Japanese resource for ${name.text}`);
      catalogs.push({ name: name.text, typeId: type.id, keys: dictionary(type, name.text) });
    });
  }
  if (!catalogs.length) throw new Error("No namespaces discovered; refusing an empty usage report.");
  if (new Set(catalogs.map((catalog) => catalog.name)).size !== catalogs.length)
    throw new Error("Duplicate namespace names.");
  const byType = new Map<number, Set<Catalog>>();
  for (const catalog of catalogs) {
    const set = byType.get(catalog.typeId) ?? new Set<Catalog>();
    set.add(catalog);
    byType.set(catalog.typeId, set);
  }
  const consumers = sources.filter((source) => {
    const file = slash(source.fileName);
    return (
      !/\/i18n\/(?:common\/)?(?:ja|en)\.ts$/.test(file) &&
      !file.includes("/i18n/locales/") &&
      (!file.startsWith(adapterRoot) || file.endsWith("/common/index.ts"))
    );
  });
  const calls: CallExpression[] = [];
  const aliases: Array<{ name: Node; initializer: Expression }> = [];
  for (const source of consumers)
    walk(source, (node) => {
      if (isCallExpression(node)) calls.push(node);
      if (isVariableDeclaration(node) && isIdentifier(node.name) && node.initializer)
        aliases.push({ name: node.name, initializer: node.initializer });
      if (isBinaryExpression(node) && node.operatorToken.kind === SyntaxKind.EqualsToken && isIdentifier(node.left))
        aliases.push({ name: node.left, initializer: node.right });
    });
  // Compiler-resolved types preserve identity across imported aliases, renamed hooks and lexical shadowing.
  const typeCache = new Map<number, Set<Catalog>>();
  function typeCatalogs(type: Type | undefined): Set<Catalog> {
    if (!type || type.isErrorType()) return new Set();
    const previous = typeCache.get(type.id);
    if (previous) return previous;
    const result = new Set<Catalog>();
    typeCache.set(type.id, result);
    if (type.isUnionType())
      for (const part of type.getTypes()) for (const catalog of typeCatalogs(part)) result.add(catalog);
    const alias = type.getAliasSymbol()?.name;
    if (alias === "Translate")
      for (const arg of type.getAliasTypeArguments())
        for (const catalog of byType.get(arg.id) ?? []) result.add(catalog);
    // A named alias such as `type T = Translate<typeof notificationJa>` still exposes TranslationKey<T>.
    if (alias)
      for (const signature of checker.getSignaturesOfType(type, SignatureKind.Call)) {
        const parameter = constraint(checker.getParameterType(signature, 0), checker);
        if (parameter?.getAliasSymbol()?.name === "TranslationKey")
          for (const arg of parameter.getAliasTypeArguments())
            for (const catalog of byType.get(arg.id) ?? []) result.add(catalog);
      }
    typeCache.set(type.id, result);
    return result;
  }
  const symbols = new Map<number, Set<Catalog>>();
  function expressionCatalogs(expression: Expression): Set<Catalog> {
    const node = bare(expression);
    const result = new Set(typeCatalogs(checker.getTypeAtLocation(node)));
    if (isConditionalExpression(node))
      for (const branch of [node.whenTrue, node.whenFalse])
        for (const catalog of expressionCatalogs(branch)) result.add(catalog);
    const symbol = checker.getSymbolAtLocation(node);
    if (symbol) for (const catalog of symbols.get(symbol.id) ?? []) result.add(catalog);
    return result;
  }
  const mergeSymbol = (id: number, incoming: Set<Catalog>) => {
    const value = symbols.get(id) ?? new Set<Catalog>();
    const before = value.size;
    for (const catalog of incoming) value.add(catalog);
    symbols.set(id, value);
    return value.size !== before;
  };
  // Follow explicitly passed translators into typed or plain helper parameters, then their local aliases.
  let changed = true;
  while (changed) {
    changed = false;
    for (const alias of aliases) {
      const incoming = expressionCatalogs(alias.initializer);
      const symbol = incoming.size && checker.getSymbolAtLocation(alias.name);
      if (symbol && mergeSymbol(symbol.id, incoming)) changed = true;
    }
    for (const call of calls) {
      if (expressionCatalogs(call.expression).size) continue;
      for (const [index, argument] of call.arguments.entries()) {
        const incoming = expressionCatalogs(argument);
        if (!incoming.size) continue;
        const signature = checker.getResolvedSignature(call);
        const parameter = signature?.getParameters()[index];
        if (
          parameter &&
          parameter.declarations.some((declaration) => {
            const node = declaration.resolve(project);
            return (
              node &&
              consumers.some((source) => slash(source.fileName) === slash(node.getSourceFile().fileName)) &&
              "body" in node.parent &&
              node.parent.body !== undefined
            );
          })
        ) {
          if (mergeSymbol(parameter.id, incoming)) changed = true;
        }
      }
    }
  }
  function mark(keys: Iterable<UsageKey>, status: "referenced" | "unknown", node: Node) {
    const reference = location(node);
    for (const key of keys) {
      if (status === "referenced" || key.status !== "referenced") key.status = status;
      if (
        !key.references.some(
          (item) =>
            item.file === reference.file && item.line === reference.line && item.expression === reference.expression,
        )
      )
        key.references.push(reference);
    }
  }
  function nestedCatalogs(expression: Expression): Set<Catalog> {
    const node = bare(expression);
    const found = expressionCatalogs(node);
    const children: Expression[] = [];
    if (isObjectLiteralExpression(node))
      for (const property of node.properties) {
        if (isPropertyAssignment(property)) children.push(property.initializer);
        else if (isShorthandPropertyAssignment(property) && isIdentifier(property.name)) children.push(property.name);
        else if (isSpreadAssignment(property)) children.push(property.expression);
      }
    else if (isArrayLiteralExpression(node))
      for (const element of node.elements) children.push(isSpreadElement(element) ? element.expression : element);
    for (const child of children) for (const catalog of nestedCatalogs(child)) found.add(catalog);
    return found;
  }
  for (const call of calls) {
    const targets = expressionCatalogs(call.expression);
    if (!targets.size) {
      // Passing a translator to code outside the analyzed project leaves its potential references unknown.
      for (const [index, argument] of call.arguments.entries()) {
        const direct = expressionCatalogs(argument);
        const incoming = nestedCatalogs(argument);
        if (!incoming.size) continue;
        const parameter = checker.getResolvedSignature(call)?.getParameters()[index];
        if (!direct.size || !parameter || !symbols.has(parameter.id))
          for (const catalog of incoming) mark(catalog.keys, "unknown", argument);
      }
      continue;
    }
    const argument = call.arguments[0];
    if (!argument) {
      diagnostic(call, "missing-key-argument", "Translation call has no key.");
      continue;
    }
    const type = checker.getTypeAtLocation(argument);
    const values = literalValues(type) ?? literalValues(checker.getTypeAtLocation(bare(argument)));
    for (const catalog of targets) {
      if (values) {
        const matching = catalog.keys.filter((key) => values.includes(key.key));
        mark(matching, targets.size === 1 ? "referenced" : "unknown", call);
        for (const value of values)
          if (!catalog.keys.some((key) => key.key === value))
            diagnostic(call, "unknown-key", `${catalog.name}.${value} is not in the Japanese resource.`);
      } else {
        const expression = bare(argument);
        const prefix = type?.isTemplateLiteralType()
          ? type.texts[0]
          : isTemplateExpression(expression)
            ? expression.head.text
            : "";
        const suffix = type?.isTemplateLiteralType()
          ? (type.texts.at(-1) ?? "")
          : isTemplateExpression(expression)
            ? (expression.templateSpans.at(-1)?.literal.text ?? "")
            : "";
        mark(
          catalog.keys.filter((key) => key.key.startsWith(prefix ?? "") && key.key.endsWith(suffix)),
          "unknown",
          call,
        );
      }
    }
  }
  // The adapter is the only translation entry point. A provider in the app composition root is allowed.
  for (const source of consumers)
    walk(source, (node) => {
      if (
        isCallExpression(node) &&
        (node.expression.kind === SyntaxKind.ImportKeyword || node.expression.getText() === "require")
      ) {
        const specifier = node.arguments[0];
        if (specifier && isStringLiteral(specifier) && ["i18next", "react-i18next"].includes(specifier.text))
          diagnostic(node, "translation-adapter-bypass", "Load translation APIs through shared/i18n.");
      }
      if (!isImportDeclaration(node) && !isExportDeclaration(node)) return;
      if (
        !node.moduleSpecifier ||
        !isStringLiteral(node.moduleSpecifier) ||
        !["i18next", "react-i18next"].includes(node.moduleSpecifier.text)
      )
        return;
      const providerOnly =
        slash(source.fileName) === appRoot + "app/app.tsx" &&
        isImportDeclaration(node) &&
        node.importClause?.namedBindings &&
        isNamedImports(node.importClause.namedBindings) &&
        node.importClause.namedBindings.elements.every(
          (item) => (item.propertyName ?? item.name).text === "I18nextProvider",
        ) &&
        !node.importClause.name;
      if (!providerOnly)
        diagnostic(
          node,
          "translation-adapter-bypass",
          "Import translation APIs through shared/i18n so key types and usage can be traced.",
        );
    });
  const keys = catalogs
    .flatMap((catalog) => catalog.keys)
    .sort((a, b) => a.namespace.localeCompare(b.namespace) || a.key.localeCompare(b.key));
  return {
    namespaces: catalogs.length,
    keys,
    referenced: keys.filter((key) => key.status === "referenced").length,
    unreferenced: keys.filter((key) => key.status === "unreferenced").length,
    unknown: keys.filter((key) => key.status === "unknown").length,
    diagnostics,
  };
}
