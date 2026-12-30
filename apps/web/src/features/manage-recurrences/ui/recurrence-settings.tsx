import { Badge, Button, ControlRow, Dialog, IconButton, Inline, Panel, Stack, Text } from "@projectflare/ui";
import { History, Pause, Pencil, Play, Plus, Repeat, Trash2 } from "lucide-react";
import { useState } from "react";
import { usePermissions } from "@/entities/project";
import { useRecurrenceMutations, useRecurrenceRuns, useRecurrences, useTaskTemplates } from "@/entities/task";
import type { Recurrence, RecurrenceRun } from "@/shared/api";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { notify, serverTime } from "@/shared/lib";
import { manageRecurrencesNs } from "../i18n";
import { describeRule, formatOccurrence, type RuleStrings } from "../model/rules";
import { RecurrenceDialog, recurrenceErrorMessage } from "./recurrence-dialog";

const runTone = {
  running: "neutral",
  created: "success",
  skipped: "neutral",
  missed: "brand",
  failed: "danger",
} as const;

/** The day a run's next task is made, in the recurrence's own time zone. */
const nextDate = (recurrence: Recurrence) =>
  recurrence.next_run_at
    ? new Intl.DateTimeFormat("en-CA", {
        timeZone: recurrence.timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(serverTime(recurrence.next_run_at))
    : null;

/**
 * The project's recurring tasks (docs/recurring-tasks.md): each one's template, rule in words, next date and last
 * run, with its runs, pause and resume, editing and deleting. Viewers see them without the controls.
 */
export function RecurrenceSettings({ projectId }: { projectId: string }) {
  const { t, locale } = useAppTranslation(manageRecurrencesNs);
  const { canEdit } = usePermissions(projectId);
  const { recurrences, isPending } = useRecurrences(projectId);
  const { templates } = useTaskTemplates(projectId);
  const { pause, resume, remove } = useRecurrenceMutations(projectId);
  const [editing, setEditing] = useState<Recurrence | "new" | null>(null);
  const [history, setHistory] = useState<Recurrence | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const fail = (failure: unknown) => notify.error(t(recurrenceErrorMessage(failure)));
  const name = (recurrence: Recurrence) => recurrence.template_name ?? t("noTemplateName");
  const ruleText = (recurrence: Recurrence) => describeRule(recurrence.rule, t as unknown as RuleStrings, locale);

  const state = (recurrence: Recurrence) => {
    if (recurrence.paused_reason === "template_deleted")
      return <Badge tone="danger">{t("pausedTemplateDeleted")}</Badge>;
    if (recurrence.paused_at) return <Badge>{t("pausedByUser")}</Badge>;
    const date = nextDate(recurrence);
    return (
      <Text size="sm" tone="muted" numeric={true}>
        {date ? t("next", { date: formatOccurrence(date, locale) }) : t("ended")}
      </Text>
    );
  };

  return (
    <Panel icon={<Repeat />} title={t("title")}>
      <Stack gap="md">
        <Text size="sm" tone="muted">
          {t("description")}
        </Text>
        {!isPending && !recurrences.length && <Text tone="muted">{t("empty")}</Text>}
        {recurrences.length > 0 && (
          <Stack gap="sm">
            {recurrences.map((recurrence) => (
              <ControlRow key={recurrence.id}>
                <Stack gap="xs">
                  <Text weight="medium" truncate={true}>
                    {name(recurrence)}
                  </Text>
                  <Text size="sm" truncate={true}>
                    {ruleText(recurrence)}
                  </Text>
                  <Inline gap="sm" wrap={true}>
                    {state(recurrence)}
                    {recurrence.last_run && (
                      <Badge tone={runTone[recurrence.last_run.status]}>
                        {t("lastRun", {
                          date: formatOccurrence(recurrence.last_run.occurrence_date, locale),
                          status: t(`runStatus.${recurrence.last_run.status}`),
                        })}
                      </Badge>
                    )}
                  </Inline>
                </Stack>
                <IconButton
                  size="sm"
                  variant="ghost"
                  label={t("history", { name: name(recurrence) })}
                  icon={<History />}
                  onClick={() => setHistory(recurrence)}
                />
                {canEdit && (
                  <>
                    {recurrence.paused_at ? (
                      <IconButton
                        size="sm"
                        variant="ghost"
                        label={t("resume", { name: name(recurrence) })}
                        icon={<Play />}
                        onClick={() =>
                          resume.mutate(recurrence.id, { onSuccess: () => notify.success(t("resumed")), onError: fail })
                        }
                      />
                    ) : (
                      <IconButton
                        size="sm"
                        variant="ghost"
                        label={t("pause", { name: name(recurrence) })}
                        icon={<Pause />}
                        onClick={() =>
                          pause.mutate(recurrence.id, { onSuccess: () => notify.success(t("paused")), onError: fail })
                        }
                      />
                    )}
                    <IconButton
                      size="sm"
                      variant="ghost"
                      label={t("edit", { name: name(recurrence) })}
                      icon={<Pencil />}
                      onClick={() => setEditing(recurrence)}
                    />
                    <IconButton
                      size="sm"
                      label={t("remove", { name: name(recurrence) })}
                      title={
                        confirming === recurrence.id ? t("removeConfirm") : t("remove", { name: name(recurrence) })
                      }
                      variant={confirming === recurrence.id ? "danger" : "ghost"}
                      icon={<Trash2 />}
                      onBlur={() => setConfirming((current) => (current === recurrence.id ? null : current))}
                      onClick={() => {
                        if (confirming !== recurrence.id) return setConfirming(recurrence.id);
                        setConfirming(null);
                        remove.mutate(recurrence.id, { onSuccess: () => notify.success(t("removed")), onError: fail });
                      }}
                    />
                  </>
                )}
              </ControlRow>
            ))}
          </Stack>
        )}
        {confirming && (
          <Text size="sm" tone="danger" aria-live="polite">
            {t("removeConfirm")}
          </Text>
        )}
        {canEdit ? (
          <Stack gap="xs">
            <div>
              <Button
                variant="secondary"
                icon={<Plus />}
                disabled={!templates.length}
                onClick={() => setEditing("new")}
              >
                {t("add")}
              </Button>
            </div>
            {!templates.length && (
              <Text size="sm" tone="muted">
                {t("noTemplates")}
              </Text>
            )}
          </Stack>
        ) : (
          <Text size="sm" tone="muted">
            {t("readOnly")}
          </Text>
        )}
      </Stack>
      {editing && (
        <RecurrenceDialog
          projectId={projectId}
          recurrence={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {history && <RunsDialog projectId={projectId} recurrence={history} onClose={() => setHistory(null)} />}
    </Panel>
  );
}

/** A recurrence's latest runs: created, skipped, missed and failed (with the error). */
function RunsDialog(props: { projectId: string; recurrence: Recurrence; onClose(): void }) {
  const { t, locale } = useAppTranslation(manageRecurrencesNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { runs, isPending } = useRecurrenceRuns(props.projectId, props.recurrence.id);
  return (
    <Dialog
      open={true}
      onClose={props.onClose}
      title={t("historyTitle", { name: props.recurrence.template_name ?? t("noTemplateName") })}
      closeLabel={commonT("dismiss")}
    >
      <Stack gap="sm">
        {!isPending && !runs.length && <Text tone="muted">{t("noRuns")}</Text>}
        {runs.map((run: RecurrenceRun) => (
          <Stack key={run.id} gap="xs">
            <Inline gap="sm" wrap={true}>
              <Text numeric={true}>{formatOccurrence(run.occurrence_date, locale)}</Text>
              <Badge tone={runTone[run.status]}>{t(`runStatus.${run.status}`)}</Badge>
              {run.attempts > 1 && (
                <Text size="sm" tone="muted">
                  {t("attempts", { count: run.attempts })}
                </Text>
              )}
            </Inline>
            {run.error && (
              <Text size="sm" tone="danger">
                {run.error}
              </Text>
            )}
          </Stack>
        ))}
      </Stack>
    </Dialog>
  );
}
