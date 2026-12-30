import { findEmojiShortcodes } from "@projectflare/core/domain/custom-emoji";
import { findTaskReferences } from "@projectflare/core/domain/task-reference";
import {
  EmojiImage,
  type MarkdownHeading,
  type MarkdownReferences,
  MarkdownView,
  ReferenceLink,
} from "@projectflare/ui";
import { useMemo, useState } from "react";
import { customEmojiLabel, useCustomEmojis } from "@/entities/custom-emoji/@x/task";
import { useProjects } from "@/entities/project/@x/task";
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

/** Task references and emoji names in a run of text, in order; an emoji name inside a reference is none. */
function findReferences(text: string) {
  const found = [...findTaskReferences(text), ...findEmojiShortcodes(text)].sort((a, b) => a.index - b.index);
  let end = 0;
  return found.filter((item) => {
    if (item.index < end) return false;
    end = item.index + item.text.length;
    return true;
  });
}

/**
 * Markdown of a project (a task's description, a comment, a wiki page) with its task references (`#12`, `PF-3`)
 * shown as links to the tasks, named by their keys, with the title and status on hover, and the organization's own
 * emoji named in it (`:ship-it:`) shown as their images. A reference to no task the reader can see, and a name of no
 * emoji of the organization, stay as written. See core's `findTaskReferences` and `findEmojiShortcodes`.
 */
export function TaskMarkdown(props: TaskMarkdownProps) {
  const { t } = useAppTranslation(taskNs);
  const statusLabel = useStatusLabel();
  const [found, setFound] = useState<string[]>([]);
  const taskOf = useReferencedTasks(props.projectId, found);
  const { projects } = useProjects();
  const workspaceId = projects.find((item) => item.id === props.projectId)?.workspace_id ?? null;
  const { emojis } = useCustomEmojis(workspaceId);
  const emojiByName = useMemo(() => new Map(emojis.map((emoji) => [emoji.name, emoji])), [emojis]);

  const references = useMemo<MarkdownReferences>(
    () => ({
      find: findReferences,
      render: (text) => {
        if (text.startsWith(":")) {
          const emoji = emojiByName.get(text.slice(1, -1));
          return emoji ? <EmojiImage src={emoji.image_url} label={customEmojiLabel(emoji.name)} /> : null;
        }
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
    [taskOf, emojiByName, statusLabel, t],
  );

  return (
    <MarkdownView
      markdown={props.markdown}
      size={props.size}
      onHeadings={props.onHeadings}
      references={references}
      // Only task references are looked up; emoji come from the organization's list.
      onReferences={(references) => setFound(references.filter((text) => !text.startsWith(":")))}
    />
  );
}
