import { ApiError } from "@/shared/api";
import { useAppTranslation, useErrorText } from "@/shared/i18n";
import { manageAutomationsNs } from "../i18n";

const known = [
  "automation_name_required",
  "invalid_automation_trigger",
  "invalid_automation_conditions",
  "invalid_automation_actions",
  "task_status_not_found",
  "assignee_not_project_member",
  "automation_rule_not_found",
  "forbidden",
] as const;

/** The limits a saved rule can reach (docs/limits.md). */
const limits = ["enabledRules", "cascadingRules", "actionsPerRule"] as const;

/** A readable message for a failed automation request. */
export function useAutomationErrorMessage() {
  const { t } = useAppTranslation(manageAutomationsNs);
  const errorText = useErrorText();
  return (error: unknown) => {
    const code = error instanceof ApiError ? error.code : null;
    if (error instanceof ApiError && code === "automation_limit_reached") {
      const limit = limits.find((candidate) => candidate === error.details.limit) ?? "enabledRules";
      return t(`limit.${limit}`, { max: Number(error.details.max) || 0 });
    }
    const match = known.find((candidate) => candidate === code);
    return match ? t(`error.${match}`) : errorText(error);
  };
}
