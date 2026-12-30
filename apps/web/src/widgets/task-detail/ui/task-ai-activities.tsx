import { Button, ItemList, ItemRow, MarkdownView, Section, Stack, Text } from "@projectflare/ui";
import { useTaskAiActivities } from "@/entities/ai-activity";
import type { Task } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { formatShortDate } from "@/shared/lib";
import { navigate } from "@/shared/routing";
import { taskDetailNs } from "../i18n";

const toolName = (tool: string) => (tool === "claude_code" ? "Claude Code" : tool);

/**
 * The AI activities linked to the task by hand (#99), each with its summary; without any, nothing shows. They are
 * what the AI Activity page shows, and change nothing of the task.
 */
export function TaskAiActivities({ task }: { task: Task }) {
  const { t, locale } = useAppTranslation(taskDetailNs);
  const { activities } = useTaskAiActivities(task.id);
  if (!activities.length) return null;
  return (
    <Section ruled={true} title={t("aiActivities")} note={String(activities.length)}>
      <Stack gap="sm">
        <ItemList label={t("aiActivities")}>
          {activities.map((activity) => (
            <ItemRow
              key={activity.id}
              title={activity.title}
              description={
                <Stack gap="xs">
                  <Text size="sm" tone="subtle">
                    {`${toolName(activity.session.tool)} · ${formatShortDate(activity.ended_at, locale)}`}
                  </Text>
                  {/* Markdown without its HTML, as on the AI Activity page. */}
                  <MarkdownView markdown={activity.summary} />
                </Stack>
              }
            />
          ))}
        </ItemList>
        <div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate({ view: "aiActivity", projectId: task.project_id, taskId: null })}
          >
            {t("openAiActivity")}
          </Button>
        </div>
      </Stack>
    </Section>
  );
}
