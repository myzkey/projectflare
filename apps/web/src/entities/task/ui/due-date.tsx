import { Icon, Inline, TablePlaceholder, Text } from "@projectflare/ui";
import { Flame } from "lucide-react";
import { useLocale } from "@/shared/i18n";
import { formatShortDate } from "@/shared/lib";
import type { DueState } from "../model/task-filters";

const dueTone = {
  overdue: "danger",
  soon: "warning",
  normal: "muted",
  none: "muted",
} as const;

export function DueDate(props: { value: string | null; state: DueState }) {
  const { locale } = useLocale();
  if (!props.value) return <TablePlaceholder />;
  return (
    <Inline gap="xs">
      <Text size="xs" tone={dueTone[props.state]} weight={props.state === "overdue" ? "semibold" : "regular"}>
        {formatShortDate(props.value, locale)}
      </Text>
      {props.state === "overdue" && <Icon icon={Flame} tone="danger" size="sm" />}
    </Inline>
  );
}
