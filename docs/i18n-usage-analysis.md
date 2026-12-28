# Translation usage analysis

The design follows the same separation as [React + i18nextで型安全に多言語対応を進めた話](https://myzkey.com/ja/posts/type-safe-i18n-react-i18next/): literal TypeScript resources owned by each slice, a typed adapter around i18next, and separate automated validation. ProjectFlare already has that foundation. This addition uses its type information to identify source references and enforces the adapter boundary.

```sh
pnpm i18n:usage
pnpm i18n:usage --json > /tmp/projectflare-i18n-usage.json
pnpm i18n:usage --strict
```

No server or database is needed. The command never deletes resources or changes the baseline.

## Responsibilities

| Layer                                          | Responsibility                                                                     |
| ---------------------------------------------- | ---------------------------------------------------------------------------------- |
| `shared/i18n/types.ts` and `useAppTranslation` | Key existence, namespace-specific key types and required interpolation arguments   |
| `i18n:validate` and resource tests             | Language completeness, variables, plural categories and untranslated UI candidates |
| `i18n:usage`                                   | Compiler-resolved source references, unresolved dynamic uses and adapter bypasses  |
| Browser and language review                    | Meaning, grammar, date/calendar behavior and context                               |

The public API remains `useAppTranslation(namespaceObject)`. Namespace objects retain slice ownership and on-demand loading; no global namespace-string registry is introduced.

## How references are resolved

`scripts/i18n/usage-analysis.ts` opens the production TypeScript project and discovers Japanese dictionaries through `defineNamespace`. It maps the resource types to `Translate<T>` and `TranslationKey<T>`, including named type aliases.

The compiler handles imported aliases, reexports, lexical shadowing, conditional expressions, narrowed unions, finite template literals and error-key helper return types. Explicitly passed translators are followed into helper parameters and local aliases. Unknown external calls and object-wrapped escapes remain conservative rather than being reported as unused.

Each basic key receives one status and source locations:

- `referenced`: a statically resolved call can select this key. This includes each member of a finite key union.
- `unreferenced`: no matching source call or unresolved potential use was found in the analyzed project.
- `unknown`: the namespace is known, but a dynamic key or translator escape prevents precise resolution. A bounded template prefix limits the affected key family when available.

An existing static reference takes precedence over an additional unknown reference. Namespaces sharing a resource type or a translator that can refer to multiple namespaces are handled conservatively.

The scan covers `apps/web/src`, `packages/ui/src` and `packages/admin/src` in the production `tsconfig.json`. Tests are excluded as evidence of product use. It does not prove that a referenced component is mounted, that a branch runs in production, or that an externally consumed API is unused. Complex object transformations and overload forwarding may require review. No automatic deletion is offered.

TypeScript configuration, syntax or semantic errors stop analysis instead of producing a misleading usage report. The implementation uses the installed, exactly pinned TypeScript 7 compiler's `unstable/sync` API. Its compatibility is covered by regression tests; review the analyzer when upgrading TypeScript.

## Enforcing the adapter boundary

Application consumers may not directly import, reexport, require or dynamically import `i18next` / `react-i18next`. The adapter owns those dependencies. The application composition root may import `I18nextProvider` to mount the provider.

A bypass is an error even without strict mode. This keeps translation calls typed and traceable without changing the rendering behavior of the app.

## Existing cleanup and the normal validation gate

`usage-baseline.json` has an empty allowance list after the [46-key cleanup](./reviews/i18n-key-cleanup-2026-12-27.md). Every remaining basic key has a resolved source reference. Resolve new findings instead of accepting them into the list.

Strict mode fails for:

1. Newly unreferenced keys absent from the baseline.
2. Unknown uses that need review.
3. Baseline entries that have been deleted or now have references (remove obsolete allowances).
4. Adapter bypasses or other usage diagnostics.

The normal `pnpm check` gate runs strict usage analysis. `.github/workflows/i18n-validation.yml` also runs resource validation and strict usage analysis for pull requests and pushes to `main`; the type check and the i18n regression tests run in the Checks workflow (`.github/workflows/check.yml`) with the rest of the suite. New findings must be resolved, not automatically appended to the baseline. If an explicitly reviewed allowance ever becomes obsolete, remove it in the same change.

The initial semantic report contains 1,429 referenced and 46 unreferenced basic keys, with no unknown uses. The earlier manual report found 42; compiler narrowing additionally excludes `layout.nav.members`, `layout.nav.integrations`, `layout.nav.plugins` and `taskDetail.source.ui`. The navigation array no longer includes those separate settings pages, and timeline UI events intentionally omit a source badge. These four were reviewed before being added to the known cleanup list.

All 46 keys and their locale/plural variants have since been removed. The current report has 54 namespaces and 1,429 basic keys: all referenced, zero unreferenced and zero unknown. The cleanup changed no remaining translation values.

Exit codes: 0 for a successful report, 1 for usage findings selected by the mode, and 2 for invalid arguments or an analysis failure. JSON includes every key, its classification and source locations, diagnostics and baseline assessment.
