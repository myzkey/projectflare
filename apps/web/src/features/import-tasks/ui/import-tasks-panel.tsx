import type { TaskImportResult, TaskImportRow } from "@projectflare/admin";
import {
  Badge,
  Button,
  CheckboxField,
  Field,
  FieldRow,
  Fieldset,
  FileButton,
  Inline,
  ItemList,
  ItemRow,
  Panel,
  ProgressBar,
  Select,
  Stack,
  Text,
} from "@projectflare/ui";
import { useQueryClient } from "@tanstack/react-query";
import { FileUp, RotateCw, Upload } from "lucide-react";
import { useState } from "react";
import { projectKey } from "@/entities/task";
import { api } from "@/shared/api";
import { apiErrorKey, useAppTranslation } from "@/shared/i18n";
import { notify } from "@/shared/lib";
import { importTasksNs } from "../i18n";
import { importTasksJa } from "../i18n/ja";
import {
  chunks,
  decodeCsv,
  guessMapping,
  type ImportField,
  importFields,
  type ImportMapping,
  importRows,
  localIssues,
  maxFileRows,
  parseCsv,
} from "../model/csv";

type RowResult = TaskImportResult["rows"][number];
type Parsed = { name: string; header: string[]; records: { line: number; cells: string[] }[] };
type Checked = {
  rows: TaskImportRow[];
  results: Map<number, RowResult>;
  newCategories: string[];
  newMilestones: string[];
};
type Run = { importId: string; batches: TaskImportRow[][]; done: number; failed: boolean };

type IssueCode = keyof typeof importTasksJa.issues;
const fieldOfIssue: Record<string, ImportField> = { startsOn: "starts_on", dueOn: "due_on" };
const newImportId = () => `imp_${crypto.randomUUID().replaceAll("-", "")}`;

/**
 * Imports tasks from a CSV file (docs/csv-import.md): read and mapped here, checked by the server (a dry run), then
 * sent 100 rows at a time. An import that stops part way resumes from the first chunk not written.
 */
export function ImportTasksPanel({ projectId }: { projectId: string }) {
  const { t } = useAppTranslation(importTasksNs);
  const queryClient = useQueryClient();
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [mapping, setMapping] = useState<ImportMapping | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [includeDuplicates, setIncludeDuplicates] = useState(false);
  const [run, setRun] = useState<Run | null>(null);
  const [created, setCreated] = useState<number | null>(null);

  const reset = () => {
    setParsed(null);
    setMapping(null);
    setProblem(null);
    setChecked(null);
    setRun(null);
    setCreated(null);
    setIncludeDuplicates(false);
  };

  const read = async (file: File) => {
    reset();
    const text = decodeCsv(await file.arrayBuffer());
    if (text === null) return setProblem(t("notUtf8"));
    const [header, ...records] = parseCsv(text);
    if (!header || !records.length) return setProblem(t("empty"));
    if (records.length > maxFileRows) return setProblem(t("tooMany", { count: records.length, max: maxFileRows }));
    setParsed({ name: file.name, header: header.cells, records });
    setMapping(guessMapping(header.cells));
  };

  const check = async () => {
    if (!parsed || !mapping) return;
    const rows = importRows(parsed.records, mapping);
    const results = new Map<number, RowResult>();
    // What the page can tell itself is not sent.
    const toSend = rows.filter((row, index) => {
      const errors = localIssues(row, parsed.records[index]!.cells.length, parsed.header.length);
      if (errors.length) results.set(row.line, { line: row.line, result: "error", errors, warnings: [] });
      return !errors.length;
    });
    const importId = newImportId();
    const newCategories = new Set<string>();
    const newMilestones = new Set<string>();
    const batches = chunks(toSend);
    setProgress({ done: 0, total: toSend.length });
    try {
      for (const [index, batch] of batches.entries()) {
        const answer = await api.importTasks(projectId, { import_id: importId, dry_run: true, rows: batch });
        for (const result of answer.rows) results.set(result.line, result);
        answer.new_categories.forEach((name) => newCategories.add(name));
        answer.new_milestones.forEach((name) => newMilestones.add(name));
        setProgress({ done: Math.min((index + 1) * batches[0]!.length, toSend.length), total: toSend.length });
      }
      setChecked({ rows, results, newCategories: [...newCategories], newMilestones: [...newMilestones] });
    } catch (error) {
      // A refusal the app has a message for (e.g. import_not_owned) says why; anything else stays generic.
      notify.error(apiErrorKey(error) ? error : t("issues.unknown", { code: "check" }));
    } finally {
      setProgress(null);
    }
  };

  const importable = (checked?.rows ?? []).filter((row) => {
    const result = checked?.results.get(row.line)?.result;
    return result === "ok" || (includeDuplicates && result === "warning");
  });

  const send = async (current: Run) => {
    let state = { ...current, failed: false };
    setRun(state);
    try {
      for (let index = state.done; index < state.batches.length; index += 1) {
        await api.importTasks(projectId, { import_id: state.importId, dry_run: false, rows: state.batches[index]! });
        state = { ...state, done: index + 1 };
        setRun(state);
      }
      const results = [...(checked?.results.values() ?? [])];
      const sent = new Set(state.batches.flat().map((row) => row.line));
      const answer = await api.finishTaskImport(projectId, {
        import_id: state.importId,
        file_name: parsed?.name ?? "",
        skipped: results.filter((row) => !sent.has(row.line) && row.result !== "error").length,
        failed: results.filter((row) => row.result === "error").length,
        new_categories: checked?.newCategories ?? [],
        new_milestones: checked?.newMilestones ?? [],
      });
      setCreated(answer.created);
      notify.success(t("done", { count: answer.created }));
    } catch {
      setRun({ ...state, failed: true });
    } finally {
      void queryClient.invalidateQueries({ queryKey: projectKey(projectId) });
    }
  };

  const issueText = (row: TaskImportRow, issue: { field: string; code: string }) => {
    const field = (fieldOfIssue[issue.field] ?? issue.field) as ImportField;
    const value = (row[field as keyof TaskImportRow] as string | undefined) ?? "";
    const code = (Object.hasOwn(importTasksJa.issues, issue.code) ? issue.code : "unknown") as IssueCode;
    return t(`issues.${code}`, { value, code: issue.code });
  };

  const counts = { ok: 0, warning: 0, skipped: 0, error: 0 };
  for (const result of checked?.results.values() ?? []) counts[result.result] += 1;
  const shown = (checked?.rows ?? []).filter(
    (row, index) => index < 10 || checked?.results.get(row.line)?.result !== "ok",
  );
  const sentRows = run ? run.batches.slice(0, run.done).flat().length : 0;
  const totalRows = run ? run.batches.flat().length : 0;
  const busy = Boolean(progress) || Boolean(run && !run.failed && created === null);

  return (
    <Panel icon={<FileUp />} title={t("title")}>
      <Stack gap="md">
        <Text size="sm" tone="muted">
          {t("description")}
        </Text>
        <Inline>
          <FileButton
            label={t("choose")}
            text={t("choose")}
            icon={<Upload />}
            accept=".csv,text/csv"
            multiple={false}
            onFiles={(files) => (files[0] ? read(files[0]) : undefined)}
          />
          {parsed && (
            <Text size="sm" tone="muted">
              {t("file", { name: parsed.name, count: parsed.records.length })}
            </Text>
          )}
        </Inline>
        {problem && (
          <div role="alert">
            <Text size="sm" tone="danger">
              {problem}
            </Text>
          </div>
        )}

        {parsed && mapping && created === null && (
          <Fieldset legend={t("mapping")}>
            <FieldRow>
              {importFields.map((field) => (
                <Field key={field} label={t(`fields.${field}`)}>
                  <Select
                    value={mapping[field] ?? ""}
                    disabled={busy || Boolean(run)}
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      setMapping({ ...mapping, [field]: value === "" ? null : Number(value) });
                      setChecked(null);
                    }}
                  >
                    <option value="">{t("notImported")}</option>
                    {parsed.header.map((name, index) => (
                      <option key={`${index}-${name}`} value={index}>
                        {name || `#${index + 1}`}
                      </option>
                    ))}
                  </Select>
                </Field>
              ))}
            </FieldRow>
          </Fieldset>
        )}

        {parsed && mapping && !checked && (
          <Inline>
            <Button disabled={busy || mapping.title === null} onClick={() => void check()}>
              {progress ? t("checking", progress) : t("check")}
            </Button>
          </Inline>
        )}

        {checked && created === null && (
          <Stack gap="sm">
            <Text size="sm" aria-live="polite">
              {t("counts", counts)}
            </Text>
            {checked.newCategories.length > 0 && (
              <Text size="sm" tone="muted">
                {t("newCategories", { names: checked.newCategories.join(", ") })}
              </Text>
            )}
            {checked.newMilestones.length > 0 && (
              <Text size="sm" tone="muted">
                {t("newMilestones", { names: checked.newMilestones.join(", ") })}
              </Text>
            )}
            <Text size="sm" tone="muted">
              {t("automations")} {t("previewNote")}
            </Text>
            <ItemList label={t("title")}>
              {shown.slice(0, 300).map((row) => {
                const result = checked.results.get(row.line);
                const issues = [...(result?.errors ?? []), ...(result?.warnings ?? [])];
                return (
                  <ItemRow
                    key={row.line}
                    title={`${t("line")} ${row.line}: ${row.title ?? ""}`}
                    badges={
                      result && (
                        <Badge
                          tone={result.result === "ok" ? "success" : result.result === "error" ? "danger" : "neutral"}
                        >
                          {t(`results.${result.result}`)}
                        </Badge>
                      )
                    }
                    description={
                      issues.length > 0 && (
                        <Stack gap="xs">
                          {issues.map((issue) => (
                            <Text
                              key={`${issue.field}-${issue.code}`}
                              size="sm"
                              tone={result?.result === "error" ? "danger" : "muted"}
                            >
                              {issueText(row, issue)}
                            </Text>
                          ))}
                        </Stack>
                      )
                    }
                  />
                );
              })}
            </ItemList>
            {counts.warning > 0 && (
              <CheckboxField
                label={t("includeDuplicates")}
                checked={includeDuplicates}
                disabled={Boolean(run)}
                onChange={(event) => setIncludeDuplicates(event.currentTarget.checked)}
              />
            )}
            {run && (
              <ProgressBar
                width="full"
                value={totalRows ? (sentRows / totalRows) * 100 : 0}
                caption={
                  run.failed
                    ? t("failed", { done: sentRows, total: totalRows })
                    : t("importing", { done: sentRows, total: totalRows })
                }
              />
            )}
            <Inline>
              {run?.failed ? (
                <Button icon={<RotateCw />} onClick={() => void send(run)}>
                  {t("resume")}
                </Button>
              ) : (
                <Button
                  disabled={busy || Boolean(run) || !importable.length}
                  onClick={() =>
                    void send({ importId: newImportId(), batches: chunks(importable), done: 0, failed: false })
                  }
                >
                  {t("import", { count: importable.length })}
                </Button>
              )}
            </Inline>
          </Stack>
        )}

        {created !== null && (
          <Stack gap="sm">
            <output>
              <Text size="sm">{t("done", { count: created })}</Text>
            </output>
            <Inline>
              <Button variant="secondary" onClick={reset}>
                {t("again")}
              </Button>
            </Inline>
          </Stack>
        )}
      </Stack>
    </Panel>
  );
}
