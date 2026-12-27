/** Static translation references through the typed adapter. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { analyzeTranslationUsage } from "./usage-analysis.ts";
import { assessUsage, type UsageBaseline } from "./usage-policy.ts";

const args = process.argv.slice(2);
if (args.some((arg) => !["--json", "--strict", "--help"].includes(arg))) {
  console.error("Unknown option. Use pnpm i18n:usage --help.");
  process.exitCode = 2;
} else if (args.includes("--help")) {
  console.log(`Usage: pnpm i18n:usage [--json] [--strict]

Reports referenced, unreferenced and unknown translation keys using TypeScript's types.
This is static source analysis, not runtime coverage. It never deletes translations.
--json    Include every key and its reference locations as JSON.
--strict  Fail on new unreferenced keys, unknown uses, obsolete baseline entries or adapter bypasses.
usage-baseline.json currently has no allowances; resolve new findings instead of accepting them.
Exit: 0 success, 1 findings, 2 invocation/type-analysis failure.`);
} else {
  try {
    const root = fileURLToPath(new URL("../../", import.meta.url));
    const report = analyzeTranslationUsage(root);
    const baseline = JSON.parse(
      readFileSync(new URL("./usage-baseline.json", import.meta.url), "utf8"),
    ) as UsageBaseline;
    const assessment = assessUsage(report, baseline);
    if (args.includes("--json")) console.log(JSON.stringify({ ...report, assessment }, null, 2));
    else {
      console.log(`i18n usage: ${report.namespaces} namespaces, ${report.keys.length} keys`);
      for (const diagnostic of report.diagnostics)
        console.log(`ERROR ${diagnostic.file}:${diagnostic.line} [${diagnostic.code}] ${diagnostic.message}`);
      for (const key of report.keys.filter((key) => key.status !== "referenced")) {
        const id = `${key.namespace}.${key.key}`;
        const classification =
          key.status === "unknown"
            ? "UNKNOWN"
            : assessment.knownUnreferenced.includes(id)
              ? "KNOWN UNREFERENCED"
              : "NEW UNREFERENCED";
        console.log(`${classification} ${id} — ${key.file}:${key.line}`);
        if (key.status === "unknown")
          for (const reference of key.references)
            console.log(`  ${reference.file}:${reference.line} ${reference.expression}`);
      }
      for (const key of assessment.obsoleteBaseline)
        console.log(`OBSOLETE BASELINE ${key}: remove the entry after reviewing the changed use.`);
      console.log(
        `${report.referenced} referenced, ${report.unreferenced} unreferenced (${assessment.knownUnreferenced.length} known, ${assessment.newUnreferenced.length} new), ${report.unknown} unknown`,
      );
    }
    if (report.diagnostics.length || (args.includes("--strict") && assessment.strictFailure)) process.exitCode = 1;
  } catch (error) {
    console.error(`i18n usage analysis failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  }
}
