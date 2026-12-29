import { findTaskReferences } from "@projectflare/core/domain/task-reference";
import { type MarkdownHeading, type MarkdownReferences, MarkdownView, ReferenceLink } from "@projectflare/ui";
import { useMemo, useState } from "react";
import type { TaskStatusDefinition } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { navigate, routePath } from "@/shared/routing";
import { taskNs } from "../i18n";
import { useReferencedTasks } from "../api/referenced-task-queries";
import { useStatusLabel } from "../model/status-label";

export type TaskMarkdownProps = {
  /** The project the text belongs to: `#12` is its task 12. */
  projectId: string | null;
  markdown: string;
  size?: "sm" | "md";
  onHeadings?(headings: MarkdownHeading[]): void;
};

/**
 * Markdown of a project (a task's description, a comment, a wiki page) with its task references (`#12`, `PF-3`)
 * shown as links to the tasks, named by their keys, with the title and status on hover. A reference to no task the
 * reader can see stays as written. See core's `findTaskReferences` for what counts as one.
 */
export function TaskMarkdown(props: TaskMarkdownProps) {
  const { t } = useAppTranslation(taskNs);
  const statusLabel = useStatusLabel();
  const [found, setFound] = useState<string[]>([]);
  const taskOf = useReferencedTasks(props.projectId, found);

  const references = useMemo<MarkdownReferences>(
    () => ({
      find: findTaskReferences,
      render: (text) => {
        const task = taskOf(text);
        if (!task?.task_key) return null;
        const route = { view: "task", projectId: task.project_id, taskId: task.id } as const;
        const status = statusLabel({ id: task.status, name: task.status_name ?? "" } as TaskStatusDefinition);
        return (
          <ReferenceLink
            href={routePath(route)}
            title={`${task.title}\n${t("field.status")}: ${status}`}
            // A status the project no longer defines tells nothing: the built-in "done" is done.
            done={task.status_is_done == null ? task.status === "done" : Boolean(task.status_is_done)}
            onNavigate={() => navigate(route)}
          >
            {task.task_key}
          </ReferenceLink>
        );
      },
    }),
    [taskOf, statusLabel, t],
  );

  return (
    <MarkdownView
      markdown={props.markdown}
      size={props.size}
      onHeadings={props.onHeadings}
      references={references}
      onReferences={setFound}
    />
  );
}
