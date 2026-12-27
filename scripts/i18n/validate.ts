/** Run `pnpm i18n:validate`; no server or database is needed. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { auditProject, type Exception } from "./audit.ts";

const args = process.argv.slice(2);
const allowed = new Set(["--json", "--strict", "--help"]);
if (args.some((arg) => !allowed.has(arg))) {
  console.error("Unknown option. Use pnpm i18n:validate --help.");
  process.exitCode = 2;
} else if (args.includes("--help")) {
  console.log(`Usage: pnpm i18n:validate [--json] [--strict]

Validates every selectable locale, independent of completeLocales.
Errors: missing files/keys/plurals, invalid resources, variables and runtime locale loaders.
Warnings: copied phrases, capitalization, literal JSX text/labels and fixed Intl locales.
--json    Print a machine-readable report.
--strict  Fail on review warnings too (default: fail only on errors).
Exit: 0 clean, 1 findings, 2 invalid invocation or validation failure.
Natural wording and actual browser behavior still need review.`);
} else {
  try {
    const root = fileURLToPath(new URL("../../", import.meta.url));
    const exceptions = JSON.parse(readFileSync(new URL("./exceptions.json", import.meta.url), "utf8")) as Exception[];
    if (
      !Array.isArray(exceptions) ||
      exceptions.some(
        (entry) => !entry.code || (!entry.file && !(entry.namespace && entry.key)) || !entry.reason?.trim(),
      )
    )
      throw new Error("Each exception needs code, file (or namespace and key), and a reason.");
    const report = auditProject(root, exceptions);
    if (args.includes("--json")) console.log(JSON.stringify(report, null, 2));
    else {
      console.log(
        `i18n: ${report.locales.length} locales, ${report.namespaces} namespaces, ${report.sourceKeys} source keys, ${report.filesScanned} files`,
      );
      for (const finding of report.findings)
        console.log(
          `${finding.severity.toUpperCase()} ${finding.file}:${finding.line} [${finding.code}] ${[finding.locale, finding.namespace, finding.key].filter(Boolean).join(" / ")}${finding.value === undefined ? "" : ` = ${JSON.stringify(finding.value)}`}\n  ${finding.message}`,
        );
      console.log(
        `${report.errors} errors, ${report.warnings} review warnings (${report.ignored} intentional warnings excluded)`,
      );
    }
    if (report.errors || (args.includes("--strict") && report.warnings)) process.exitCode = 1;
  } catch (error) {
    console.error(`i18n validation failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  }
}
