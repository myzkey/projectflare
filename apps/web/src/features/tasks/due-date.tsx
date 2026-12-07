import type { Locale } from "@projectflare/admin";
import { Icon, Inline, TablePlaceholder, Text } from "@projectflare/ui";
import { Flame } from "lucide-react";
import { formatShortDate } from "@/shared/format-date";
import type { DueState } from "@/shared/tasks/task-filters";

const dueTone = {
  overdue: "danger",
  soon: "warning",
  normal: "muted",
  none: "muted",
} as const;

export function DueDate(props: { value: string | null; state: DueState; locale: Locale }) {
  if (!props.value) return <TablePlaceholder />;
  return (
    <Inline gap="xs">
      <Text size="xs" tone={dueTone[props.state]} weight={props.state === "overdue" ? "semibold" : "regular"}>
        {formatShortDate(props.value, props.locale)}
      </Text>
      {props.state === "overdue" && <Icon icon={Flame} tone="danger" size="sm" />}
    </Inline>
  );
}
