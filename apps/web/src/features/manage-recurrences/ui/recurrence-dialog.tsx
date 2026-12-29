import { recurrenceDueOffsetMaxDays, recurrenceIntervalLimits } from "@projectflare/core/domain/recurrence";
import {
  Button,
  CheckboxField,
  Dialog,
  Field,
  FieldRow,
  Fieldset,
  Form,
  Inline,
  Input,
  Select,
  Stack,
  Text,
} from "@projectflare/ui";
import { useMemo, useState } from "react";
import { AssigneeOptions } from "@/entities/member";
import { useMilestones, useRecurrenceMutations, useTaskTemplates } from "@/entities/task";
import { ApiError, type Recurrence, type RecurrenceRule } from "@/shared/api";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { notify } from "@/shared/lib";
import { manageRecurrencesNs } from "../i18n";
import { recurrenceOrdinal } from "../i18n/ordinal-forms";
import {
  browserTimeZone,
  formatOccurrence,
  previewOccurrences,
  timeZones,
  weekdayName,
  weekdays,
} from "../model/rules";

const errorKeys = [
  "recurrence_rule_invalid",
  "recurrence_interval_invalid",
  "recurrence_weekdays_invalid",
  "recurrence_day_invalid",
  "recurrence_timezone_invalid",
  "recurrence_starts_on_invalid",
  "recurrence_ends_on_invalid",
  "recurrence_ends_before_start",
  "recurrence_due_offset_invalid",
  "recurrence_template_required",
  "recurrence_template_missing",
  "recurrence_limit_reached",
  "template_not_found",
  "assignee_not_member",
  "milestone_not_found",
] as const;

export function recurrenceErrorMessage(failure: unknown): `errors.${(typeof errorKeys)[number] | "failed"}` {
  const code = failure instanceof ApiError ? failure.code : "";
  return `errors.${(errorKeys as readonly string[]).includes(code) ? (code as (typeof errorKeys)[number]) : "failed"}`;
}

const todayIn = (timezone: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );

type Draft = {
  templateId: string;
  freq: RecurrenceRule["freq"];
  interval: number;
  weekdays: number[];
  monthlyBy: "day" | "weekday";
  day: number;
  week: 1 | 2 | 3 | 4 | -1;
  weekday: number;
  startsOn: string;
  endsOn: string;
  timezone: string;
  dueOffsetDays: number;
  startOnOccurrence: boolean;
  skipIfOpen: boolean;
  assigneeUserId: string;
  milestoneId: string;
};

function draftOf(recurrence: Recurrence | null, templateId: string): Draft {
  const timezone = recurrence?.timezone ?? browserTimeZone();
  const rule = recurrence?.rule;
  return {
    templateId: recurrence?.template_id ?? templateId,
    freq: rule?.freq ?? "weekly",
    interval: rule?.interval ?? 1,
    weekdays: rule && rule.freq === "weekly" ? rule.weekdays : [1],
    monthlyBy: rule && rule.freq === "monthly" && "week" in rule ? "weekday" : "day",
    day: rule && rule.freq === "monthly" && "day" in rule ? rule.day : 1,
    week: rule && rule.freq === "monthly" && "week" in rule ? rule.week : 1,
    weekday: rule && rule.freq === "monthly" && "weekday" in rule ? rule.weekday : 1,
    startsOn: recurrence?.starts_on ?? todayIn(timezone),
    endsOn: recurrence?.ends_on ?? "",
    timezone,
    dueOffsetDays: recurrence?.due_offset_days ?? 0,
    startOnOccurrence: recurrence?.start_on_occurrence ?? true,
    skipIfOpen: recurrence?.skip_if_open ?? false,
    assigneeUserId: recurrence?.assignee_user_id ?? "",
    milestoneId: recurrence?.milestone_id ?? "",
  };
}

function ruleOf(draft: Draft): RecurrenceRule {
  const interval = Math.min(Math.max(1, Math.round(draft.interval) || 1), recurrenceIntervalLimits[draft.freq]);
  if (draft.freq === "daily") return { freq: "daily", interval };
  if (draft.freq === "weekly") return { freq: "weekly", interval, weekdays: [...draft.weekdays].sort() };
  if (draft.monthlyBy === "day") return { freq: "monthly", interval, day: draft.day };
  return { freq: "monthly", interval, week: draft.week, weekday: draft.weekday };
}

/** A recurrence's settings in a dialog, with the next five dates it would make. */
export function RecurrenceDialog(props: { projectId: string; recurrence: Recurrence | null; onClose(): void }) {
  const { t, locale } = useAppTranslation(manageRecurrencesNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { templates } = useTaskTemplates(props.projectId);
  const { milestones } = useMilestones(props.projectId);
  const { create, update } = useRecurrenceMutations(props.projectId);
  const [draft, setDraft] = useState(() => draftOf(props.recurrence, templates[0]?.id ?? ""));
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const rule = ruleOf(draft);
  const zones = useMemo(() => timeZones(draft.timezone), [draft.timezone]);
  const preview = previewOccurrences({
    rule,
    startsOn: draft.startsOn,
    endsOn: draft.endsOn || null,
    timezone: draft.timezone,
  });
  const busy = create.isPending || update.isPending;
  const templateId = draft.templateId || templates[0]?.id || "";

  return (
    <Dialog
      open={true}
      onClose={props.onClose}
      title={props.recurrence ? t("editTitle") : t("newTitle")}
      closeLabel={commonT("dismiss")}
      size="lg"
    >
      <Form
        onSubmit={(event) => {
          event.preventDefault();
          const body = {
            template_id: templateId,
            rule,
            timezone: draft.timezone,
            startsOn: draft.startsOn,
            endsOn: draft.endsOn || null,
            due_offset_days: draft.dueOffsetDays,
            start_on_occurrence: draft.startOnOccurrence,
            skip_if_open: draft.skipIfOpen,
            assignee_user_id: draft.assigneeUserId || null,
            milestone_id: draft.milestoneId || null,
          };
          const done = {
            onSuccess: () => {
              notify.success(t("saved"));
              props.onClose();
            },
            onError: (failure: unknown) => notify.error(t(recurrenceErrorMessage(failure))),
          };
          if (props.recurrence) update.mutate({ recurrenceId: props.recurrence.id, ...body }, done);
          else create.mutate(body, done);
        }}
      >
        <Field label={t("form.template")}>
          <Select value={templateId} onChange={(event) => set("templateId", event.currentTarget.value)} required={true}>
            {!templateId && <option value="">{t("noTemplateName")}</option>}
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </Select>
        </Field>
        <FieldRow>
          <Field label={t("form.frequency")}>
            <Select value={draft.freq} onChange={(event) => set("freq", event.currentTarget.value as Draft["freq"])}>
              <option value="daily">{t("form.daily")}</option>
              <option value="weekly">{t("form.weekly")}</option>
              <option value="monthly">{t("form.monthly")}</option>
            </Select>
          </Field>
          <Field
            label={t("form.interval")}
            hint={t(
              draft.freq === "daily"
                ? "form.intervalDaily"
                : draft.freq === "weekly"
                  ? "form.intervalWeekly"
                  : "form.intervalMonthly",
              { count: Math.max(1, Math.round(draft.interval) || 1) },
            )}
          >
            <Input
              type="number"
              min={1}
              max={recurrenceIntervalLimits[draft.freq]}
              value={String(draft.interval)}
              onChange={(event) => set("interval", Number(event.currentTarget.value))}
            />
          </Field>
        </FieldRow>
        {draft.freq === "weekly" && (
          <Fieldset legend={t("form.weekdays")}>
            <Inline gap="md" wrap={true}>
              {weekdays.map((day) => (
                <CheckboxField
                  key={day}
                  label={weekdayName(day, locale)}
                  checked={draft.weekdays.includes(day)}
                  onChange={(event) =>
                    set(
                      "weekdays",
                      event.currentTarget.checked
                        ? [...draft.weekdays, day]
                        : draft.weekdays.filter((candidate) => candidate !== day),
                    )
                  }
                />
              ))}
            </Inline>
          </Fieldset>
        )}
        {draft.freq === "monthly" && (
          <>
            <Field label={t("form.monthlyBy")}>
              <Select
                value={draft.monthlyBy}
                onChange={(event) => set("monthlyBy", event.currentTarget.value as Draft["monthlyBy"])}
              >
                <option value="day">{t("form.byDay")}</option>
                <option value="weekday">{t("form.byWeekday")}</option>
              </Select>
            </Field>
            {draft.monthlyBy === "day" ? (
              <Field label={t("form.day")} hint={draft.day >= 29 ? t("form.dayHint") : undefined}>
                <Select value={String(draft.day)} onChange={(event) => set("day", Number(event.currentTarget.value))}>
                  {Array.from({ length: 31 }, (_, index) => index + 1).map((day) => (
                    <option key={day} value={day}>
                      {day}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <FieldRow>
                <Field label={t("form.week")}>
                  <Select
                    value={String(draft.week)}
                    onChange={(event) => set("week", Number(event.currentTarget.value) as Draft["week"])}
                  >
                    {([1, 2, 3, 4] as const).map((week) => (
                      <option key={week} value={week}>
                        {t("form.nth", { n: recurrenceOrdinal(week, draft.weekday, locale) ?? week })}
                      </option>
                    ))}
                    <option value={-1}>{recurrenceOrdinal(-1, draft.weekday, locale) ?? t("form.last")}</option>
                  </Select>
                </Field>
                <Field label={t("form.weekday")}>
                  <Select
                    value={String(draft.weekday)}
                    onChange={(event) => set("weekday", Number(event.currentTarget.value))}
                  >
                    {weekdays.map((day) => (
                      <option key={day} value={day}>
                        {weekdayName(day, locale, "long")}
                      </option>
                    ))}
                  </Select>
                </Field>
              </FieldRow>
            )}
          </>
        )}
        <FieldRow>
          <Field label={t("form.startsOn")}>
            <Input
              type="date"
              value={draft.startsOn}
              required={true}
              onChange={(event) => set("startsOn", event.currentTarget.value)}
            />
          </Field>
          <Field label={t("form.endsOn")}>
            <Input type="date" value={draft.endsOn} onChange={(event) => set("endsOn", event.currentTarget.value)} />
          </Field>
        </FieldRow>
        <FieldRow>
          <Field label={t("form.timezone")}>
            <Select value={draft.timezone} onChange={(event) => set("timezone", event.currentTarget.value)}>
              {zones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("form.dueOffset")} hint={t("form.dueOffsetHint")}>
            <Input
              type="number"
              min={0}
              max={recurrenceDueOffsetMaxDays}
              value={String(draft.dueOffsetDays)}
              onChange={(event) =>
                set("dueOffsetDays", Math.max(0, Math.round(Number(event.currentTarget.value)) || 0))
              }
            />
          </Field>
        </FieldRow>
        <FieldRow>
          <Field label={t("form.assignee")}>
            <Select value={draft.assigneeUserId} onChange={(event) => set("assigneeUserId", event.currentTarget.value)}>
              <AssigneeOptions
                projectId={props.projectId}
                current={draft.assigneeUserId ? { id: draft.assigneeUserId } : null}
              />
            </Select>
          </Field>
          <Field label={t("form.milestone")}>
            <Select value={draft.milestoneId} onChange={(event) => set("milestoneId", event.currentTarget.value)}>
              <option value="">{t("form.noMilestone")}</option>
              {milestones.map((milestone) => (
                <option key={milestone.id} value={milestone.id}>
                  {milestone.name}
                </option>
              ))}
            </Select>
          </Field>
        </FieldRow>
        <Stack gap="xs">
          <CheckboxField
            label={t("form.startOnOccurrence")}
            checked={draft.startOnOccurrence}
            onChange={(event) => set("startOnOccurrence", event.currentTarget.checked)}
          />
          <CheckboxField
            label={t("form.skipIfOpen")}
            checked={draft.skipIfOpen}
            onChange={(event) => set("skipIfOpen", event.currentTarget.checked)}
          />
        </Stack>
        <Fieldset legend={t("form.preview")}>
          {preview.length ? (
            <Inline gap="sm" wrap={true}>
              {preview.map((date) => (
                <Text key={date} size="sm" numeric={true}>
                  {formatOccurrence(date, locale)}
                </Text>
              ))}
            </Inline>
          ) : (
            <Text size="sm" tone="muted">
              {t("form.previewNone")}
            </Text>
          )}
        </Fieldset>
        <Inline justify="end" gap="sm">
          <Button variant="secondary" onClick={props.onClose}>
            {commonT("cancel")}
          </Button>
          <Button type="submit" disabled={busy || !templateId || (draft.freq === "weekly" && !draft.weekdays.length)}>
            {t("form.save")}
          </Button>
        </Inline>
      </Form>
    </Dialog>
  );
}
