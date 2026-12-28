import { DescriptionList, IdLabel, Inline, SkeletonLines, Stack, TagList, Text } from "@projectflare/ui";
import {
  DueDate,
  taskNs,
  useStatusLabel,
  useTaskClassifier,
  useTaskDescription,
  useTaskStatuses,
} from "@/entities/task";
import type { Task } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";

/** How much of the description the card shows, in characters. */
const excerptLength = 160;

/** The description as plain text (Markdown marks left out), cut to a short excerpt. */
function excerptOf(markdown: string | null | undefined): string {
  const text = (markdown ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^[\s>#*-]+|[*_`~]/gm, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > excerptLength ? `${text.slice(0, excerptLength)}…` : text;
}

/**
 * A task at a glance, for the card shown while the pointer rests on its title in the list. The list leaves
 * descriptions out: the card reads the task on its own when it opens (and keeps it for opening the task).
 */
export function TaskHoverDetails(props: { projectId: string | null; task: Task }) {
  const { t } = useAppTranslation(taskNs);
  const { dueState } = useTaskClassifier(props.projectId);
  const { task } = props;
  const statusLabel = useStatusLabel();
  const status = useTaskStatuses(props.projectId).find((candidate) => candidate.id === task.status);
  const read = useTaskDescription(props.projectId, task.id);
  const description = excerptOf(task.description ?? read.description);
  const items = [
    { label: t("field.status"), value: status ? statusLabel(status) : (task.status_name ?? task.status) },
    { label: t("field.assignee"), value: task.assignee_name || "—" },
    { label: t("field.due"), value: task.due_on ? <DueDate value={task.due_on} state={dueState(task)} /> : "—" },
  ];
  if (task.category_name || task.tags.length) {
    items.push({
      label: t("field.tags"),
      value: (
        <TagList
          items={task.tags}
          category={task.category_name ? { name: task.category_name, color: task.category_color } : undefined}
        />
      ),
    });
  }
  return (
    <Stack gap="sm">
      <Inline gap="sm" align="start">
        {task.task_key && <IdLabel>{task.task_key}</IdLabel>}
        <Text weight="medium">{task.title}</Text>
      </Inline>
      {!description && task.description === null && read.isPending ? (
        <SkeletonLines count={2} />
      ) : (
        <Text size="xs" tone={description ? "default" : "muted"}>
          {description || t("noDescription")}
        </Text>
      )}
      <DescriptionList items={items} />
    </Stack>
  );
}
