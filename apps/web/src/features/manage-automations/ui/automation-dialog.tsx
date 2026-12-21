import {
  Button,
  Card,
  CheckboxField,
  Dialog,
  Field,
  FieldRow,
  Form,
  IconButton,
  Inline,
  Input,
  Section,
  Select,
  Stack,
  Text,
} from "@projectflare/ui";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { AssigneeOptions } from "@/entities/member";
import { priorities, taskNs, useStatusLabel, useTaskStatuses } from "@/entities/task";
import type { AutomationAction, AutomationCondition, AutomationRule, AutomationTrigger } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { notify } from "@/shared/lib";
import { useSaveAutomation } from "../api/automation-queries";
import { manageAutomationsNs } from "../i18n";
import {
  type AutomationDraft,
  actionTypes,
  conditionFields,
  defaultAction,
  defaultCondition,
  defaultTrigger,
  draftOf,
  draftProblem,
  emptyDraft,
  maxActions,
  maxConditions,
  needsValue,
  normalizeDraft,
  operatorsFor,
  templateVariables,
  triggerTypes,
  watchableFields,
} from "../model/automation-draft";
import { useAutomationErrorMessage } from "../model/error-message";

const triggerKey = (type: AutomationTrigger["type"]) =>
  type.replace("task.", "") as "created" | "status_changed" | "field_changed" | "overdue";

/** Creates a rule, or edits `rule`. Mount it with a key per rule so the form starts from that rule. */
export function AutomationDialog(props: { projectId: string | null; rule: AutomationRule | null; onClose(): void }) {
  const { t } = useAppTranslation(manageAutomationsNs);
  const save = useSaveAutomation(props.projectId);
  const errorMessage = useAutomationErrorMessage();
  const statuses = useActiveStatuses(props.projectId);
  const [draft, setDraft] = useState<AutomationDraft>(() => (props.rule ? draftOf(props.rule) : emptyDraft()));
  const update = (patch: Partial<AutomationDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const setCondition = (index: number, condition: AutomationCondition) =>
    update({ conditions: draft.conditions.map((item, at) => (at === index ? condition : item)) });
  const setAction = (index: number, action: AutomationAction) =>
    update({ actions: draft.actions.map((item, at) => (at === index ? action : item)) });

  return (
    <Dialog
      open={true}
      size="lg"
      title={props.rule ? t("editTitle") : t("createTitle")}
      closeLabel={t("close")}
      onClose={props.onClose}
    >
      <Form
        aria-label={props.rule ? t("editTitle") : t("createTitle")}
        gap="lg"
        onSubmit={(event) => {
          event.preventDefault();
          const problem = draftProblem(draft);
          if (problem) return notify.error(t(`problem.${problem}`));
          save.mutate(
            { id: props.rule?.id ?? null, body: normalizeDraft(draft) },
            {
              onSuccess: () => {
                notify.success(t("saved"));
                props.onClose();
              },
              onError: (error) => notify.error(errorMessage(error)),
            },
          );
        }}
      >
        <Field label={t("name")}>
          <Input
            name="automation-name"
            maxLength={120}
            placeholder={t("namePlaceholder")}
            value={draft.name}
            onChange={(event) => update({ name: event.currentTarget.value })}
          />
        </Field>

        <Section title={t("whenLabel")}>
          <Field label={t("trigger")}>
            <Select
              value={draft.trigger.type}
              onChange={(event) =>
                update({ trigger: defaultTrigger(event.currentTarget.value as AutomationTrigger["type"]) })
              }
            >
              {triggerTypes.map((type) => (
                <option key={type} value={type}>
                  {t(`triggerType.${triggerKey(type)}`)}
                </option>
              ))}
            </Select>
          </Field>
          {draft.trigger.type === "task.status_changed" && (
            <StatusChangeFields
              projectId={props.projectId}
              trigger={draft.trigger}
              onChange={(trigger) => update({ trigger })}
            />
          )}
          {draft.trigger.type === "task.field_changed" && (
            <Field label={t("watchedField")}>
              <Select
                value={draft.trigger.field}
                onChange={(event) =>
                  update({ trigger: { type: "task.field_changed", field: event.currentTarget.value } })
                }
              >
                {watchableFields.map((field) => (
                  <option key={field} value={field}>
                    {t(`field.${field}`)}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </Section>

        <Section title={t("conditions")}>
          {draft.conditions.length ? (
            <Stack gap="sm">
              {draft.conditions.map((condition, index) => (
                <ConditionRow
                  // Rows have no id; every input is controlled, so index keys are safe.
                  key={index}
                  projectId={props.projectId}
                  condition={condition}
                  onChange={(next) => setCondition(index, next)}
                  onRemove={() => update({ conditions: draft.conditions.filter((_, at) => at !== index) })}
                />
              ))}
            </Stack>
          ) : (
            <Text size="sm" tone="muted">
              {t("noConditions")}
            </Text>
          )}
          <div>
            <Button
              size="sm"
              variant="secondary"
              icon={<Plus />}
              disabled={draft.conditions.length >= maxConditions}
              onClick={() => update({ conditions: [...draft.conditions, defaultCondition("priority")] })}
            >
              {t("addCondition")}
            </Button>
          </div>
        </Section>

        <Section title={t("thenLabel")} meta={t("actionLimit", { count: maxActions })}>
          {draft.actions.map((action, index) => (
            <ActionRow
              key={index}
              projectId={props.projectId}
              action={action}
              onChange={(next) => setAction(index, next)}
              onRemove={() => update({ actions: draft.actions.filter((_, at) => at !== index) })}
            />
          ))}
          <div>
            <Button
              size="sm"
              variant="secondary"
              icon={<Plus />}
              disabled={draft.actions.length >= maxActions}
              onClick={() =>
                update({ actions: [...draft.actions, defaultAction("set_status", statuses[0]?.id ?? "")] })
              }
            >
              {t("addAction")}
            </Button>
          </div>
        </Section>

        <Stack gap="xs">
          <CheckboxField
            label={t("enabledField")}
            checked={draft.enabled}
            onChange={(event) => update({ enabled: event.currentTarget.checked })}
          />
          <CheckboxField
            label={t("cascade")}
            checked={draft.cascade}
            onChange={(event) => update({ cascade: event.currentTarget.checked })}
          />
          <Text size="xs" tone="subtle">
            {t("cascadeHelp")}
          </Text>
        </Stack>

        <Inline justify="end" gap="sm">
          <Button variant="secondary" onClick={props.onClose}>
            {t("cancel")}
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {t("save")}
          </Button>
        </Inline>
      </Form>
    </Dialog>
  );
}

function useActiveStatuses(projectId: string | null) {
  return useTaskStatuses(projectId).filter((status) => !status.is_archived);
}

function StatusOptions({ projectId, current }: { projectId: string | null; current?: string }) {
  const statuses = useTaskStatuses(projectId);
  const statusLabel = useStatusLabel();
  return (
    <>
      {statuses
        .filter((status) => !status.is_archived || status.id === current)
        .map((status) => (
          <option key={status.id} value={status.id}>
            {statusLabel(status)}
          </option>
        ))}
    </>
  );
}

function StatusChangeFields(props: {
  projectId: string | null;
  trigger: Extract<AutomationTrigger, { type: "task.status_changed" }>;
  onChange(trigger: AutomationTrigger): void;
}) {
  const { t } = useAppTranslation(manageAutomationsNs);
  return (
    <FieldRow>
      <Field label={t("fromStatus")}>
        <Select
          value={props.trigger.from ?? ""}
          onChange={(event) => props.onChange({ ...props.trigger, from: event.currentTarget.value })}
        >
          <option value="">{t("anyStatus")}</option>
          <StatusOptions projectId={props.projectId} current={props.trigger.from} />
        </Select>
      </Field>
      <Field label={t("toStatus")}>
        <Select
          value={props.trigger.to ?? ""}
          onChange={(event) => props.onChange({ ...props.trigger, to: event.currentTarget.value })}
        >
          <option value="">{t("anyStatus")}</option>
          <StatusOptions projectId={props.projectId} current={props.trigger.to} />
        </Select>
      </Field>
    </FieldRow>
  );
}

function ConditionRow(props: {
  projectId: string | null;
  condition: AutomationCondition;
  onChange(condition: AutomationCondition): void;
  onRemove(): void;
}) {
  const { t } = useAppTranslation(manageAutomationsNs);
  const { condition } = props;
  const operators = operatorsFor(condition.field);
  const ops = operators.includes(condition.op) ? operators : [condition.op, ...operators];
  return (
    <Inline gap="sm">
      <Select
        aria-label={t("conditionField")}
        value={condition.field}
        onChange={(event) =>
          props.onChange(defaultCondition(event.currentTarget.value as AutomationCondition["field"]))
        }
      >
        {conditionFields.map((field) => (
          <option key={field} value={field}>
            {t(`field.${field}`)}
          </option>
        ))}
      </Select>
      <Select
        aria-label={t("conditionOp")}
        value={condition.op}
        onChange={(event) => {
          const op = event.currentTarget.value as AutomationCondition["op"];
          props.onChange({ ...condition, op, value: needsValue(op) ? (condition.value ?? "") : null });
        }}
      >
        {ops.map((op) => (
          <option key={op} value={op}>
            {t(`op.${op}`)}
          </option>
        ))}
      </Select>
      {needsValue(condition.op) && (
        <ConditionValue
          projectId={props.projectId}
          condition={condition}
          onChange={(value) => props.onChange({ ...condition, value })}
        />
      )}
      <IconButton size="sm" variant="ghost" label={t("remove")} icon={<X />} onClick={props.onRemove} />
    </Inline>
  );
}

function ConditionValue(props: {
  projectId: string | null;
  condition: AutomationCondition;
  onChange(value: string | string[]): void;
}) {
  const { t } = useAppTranslation(manageAutomationsNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { field, value } = props.condition;
  const list = Array.isArray(value);
  const text = list ? value.join(", ") : (value ?? "");
  const label = t("conditionValue");
  if (!list && field === "status") {
    return (
      <Select aria-label={label} value={text} onChange={(event) => props.onChange(event.currentTarget.value)}>
        <option value="" disabled={true}>
          {t("status")}
        </option>
        <StatusOptions projectId={props.projectId} current={text} />
      </Select>
    );
  }
  if (!list && field === "priority") {
    return (
      <Select aria-label={label} value={text} onChange={(event) => props.onChange(event.currentTarget.value)}>
        <option value="" disabled={true}>
          {t("priority")}
        </option>
        {priorities.map((priority) => (
          <option key={priority} value={priority}>
            {taskT(`priority.${priority}`)}
          </option>
        ))}
      </Select>
    );
  }
  if (!list && field === "assignee_user_id") {
    return (
      <Select aria-label={label} value={text} onChange={(event) => props.onChange(event.currentTarget.value)}>
        <AssigneeOptions projectId={props.projectId} current={text ? { id: text } : null} />
      </Select>
    );
  }
  return (
    <Input
      aria-label={label}
      value={text}
      onChange={(event) => {
        const next = event.currentTarget.value;
        props.onChange(
          list
            ? next
                .split(",")
                .map((part) => part.trim())
                .filter(Boolean)
            : next,
        );
      }}
    />
  );
}

function ActionRow(props: {
  projectId: string | null;
  action: AutomationAction;
  onChange(action: AutomationAction): void;
  onRemove(): void;
}) {
  const { t } = useAppTranslation(manageAutomationsNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const statuses = useActiveStatuses(props.projectId);
  const { action } = props;
  return (
    <Card density="compact">
      <Inline gap="sm">
        <Select
          aria-label={t("actionType")}
          value={action.type}
          onChange={(event) =>
            props.onChange(defaultAction(event.currentTarget.value as AutomationAction["type"], statuses[0]?.id))
          }
        >
          {actionTypes.map((type) => (
            <option key={type} value={type}>
              {t(`actionKind.${type}`)}
            </option>
          ))}
        </Select>
        {action.type === "set_status" && (
          <Select
            aria-label={t("status")}
            value={action.status}
            onChange={(event) => props.onChange({ ...action, status: event.currentTarget.value })}
          >
            <option value="" disabled={true}>
              {t("status")}
            </option>
            <StatusOptions projectId={props.projectId} current={action.status} />
          </Select>
        )}
        {action.type === "assign" && (
          <Select
            aria-label={t("assignee")}
            value={action.user_id ?? ""}
            onChange={(event) => props.onChange({ ...action, user_id: event.currentTarget.value || null })}
          >
            <AssigneeOptions projectId={props.projectId} current={action.user_id ? { id: action.user_id } : null} />
          </Select>
        )}
        {action.type === "set_priority" && (
          <Select
            aria-label={t("priority")}
            value={action.priority}
            onChange={(event) => props.onChange({ ...action, priority: event.currentTarget.value })}
          >
            {priorities.map((priority) => (
              <option key={priority} value={priority}>
                {taskT(`priority.${priority}`)}
              </option>
            ))}
          </Select>
        )}
        {action.type === "set_due" && (
          <Select
            aria-label={t("inDays")}
            value={String(action.in_days)}
            onChange={(event) => props.onChange({ ...action, in_days: Number(event.currentTarget.value) })}
          >
            {dueChoices(action.in_days).map((days) => (
              <option key={days} value={days}>
                {t("daysLater", { count: days })}
              </option>
            ))}
          </Select>
        )}
        {action.type === "webhook" && (
          <Input
            aria-label={t("webhookUrl")}
            type="url"
            inputMode="url"
            placeholder="https://example.com/hook"
            value={action.url}
            onChange={(event) => props.onChange({ ...action, url: event.currentTarget.value })}
          />
        )}
        {action.type === "notify" && (
          <Input
            aria-label={t("notifyTitle")}
            placeholder={t("notifyTitle")}
            maxLength={200}
            value={action.title}
            onChange={(event) => props.onChange({ ...action, title: event.currentTarget.value })}
          />
        )}
        <IconButton size="sm" variant="ghost" label={t("remove")} icon={<X />} onClick={props.onRemove} />
      </Inline>
      {action.type === "notify" && (
        <Stack gap="xs">
          <Input
            aria-label={t("notifyBody")}
            placeholder={t("notifyBody")}
            maxLength={1000}
            value={action.body}
            onChange={(event) => props.onChange({ ...action, body: event.currentTarget.value })}
          />
          <Text size="xs" tone="subtle">
            {t("templateHelp", { variables: templateVariables.join(" ") })}
          </Text>
        </Stack>
      )}
    </Card>
  );
}

const commonDueDays = [1, 2, 3, 5, 7, 14, 30];
/** A few usual choices, plus the rule's own value if it is another one. */
function dueChoices(current: number) {
  return commonDueDays.includes(current) ? commonDueDays : [...commonDueDays, current].sort((a, b) => a - b);
}
