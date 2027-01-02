import { IconButton, Inline } from "@projectflare/ui";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { Task } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { taskDetailNs } from "../i18n";
import { stepsOf } from "../model/task-steps";

/** ∧ ∨: the previous and the next task of the list (K and J do the same). */
export function TaskSteps({
  order,
  task,
  onOpenTask,
}: {
  order: readonly string[];
  task: Task;
  onOpenTask(id: string): void;
}) {
  const { t } = useAppTranslation(taskDetailNs);
  if (order.length < 2) return null;
  const { k, j } = stepsOf(order, task.id, onOpenTask);
  return (
    <Inline gap="none">
      <IconButton
        variant="ghost"
        size="sm"
        label={`${t("previousTask")} (K)`}
        icon={<ChevronUp />}
        disabled={!k}
        onClick={() => k?.()}
      />
      <IconButton
        variant="ghost"
        size="sm"
        label={`${t("nextTask")} (J)`}
        icon={<ChevronDown />}
        disabled={!j}
        onClick={() => j?.()}
      />
    </Inline>
  );
}
