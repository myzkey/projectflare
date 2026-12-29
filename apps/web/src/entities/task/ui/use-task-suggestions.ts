import { type TypedTaskReference, typedTaskReference } from "@projectflare/core/domain/task-reference";
import type { EditorSuggestionSource } from "@projectflare/ui";
import { useEffect, useMemo, useState } from "react";
import { useProjects } from "@/entities/project/@x/task";
import type { TaskStatusDefinition } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { taskNs } from "../i18n";
import { useTasks } from "../api/task-queries";
import { useWorkspaceTasks } from "../api/workspace-task-queries";
import { useStatusLabel } from "../model/status-label";
import { matchTaskSuggestions } from "../model/task-suggestions";

/** How long typing pauses before tasks are searched for. */
const taskSearchDelay = 200;

/** True once `wanted` has held for `delay` ms; false as soon as it does not. */
function useSettled(wanted: boolean, delay: number) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!wanted) return;
    const timer = setTimeout(() => setSettled(true), delay);
    return () => {
      clearTimeout(timer);
      setSettled(false);
    };
  }, [wanted, delay]);
  return wanted && settled;
}

/**
 * Tasks to suggest while writing Markdown of a project (`projectId`): after `#` its own tasks, after a project's key
 * and `-` (`WEB-`) that project's, by number or title (matchTaskSuggestions). Where a reference may be written is
 * core's rule (`typedTaskReference`, as `findTaskReferences`), and a key of no project the reader can see suggests
 * nothing. The project's own tasks come from its task list in the cache (no request); another project's, and the
 * project's own when its list is not read, from the tasks the reader can see across projects (the command palette's
 * read, shared with it), asked for once typing has paused (taskSearchDelay) and not if the reference is left first.
 * Choosing writes `#12` for the project's own task and `WEB-12` for another's, then a space.
 */
export function useTaskSuggestions(projectId: string | null): EditorSuggestionSource {
  const { t } = useAppTranslation(taskNs);
  const statusLabel = useStatusLabel();
  const { projects } = useProjects();
  const project = projects.find((item) => item.id === projectId) ?? null;
  const { tasks: listed, cached } = useTasks(projectId, { onlyIfCached: true });
  const [typed, setTyped] = useState<TypedTaskReference | null>(null);

  const target = typed
    ? typed.projectKey
      ? (projects.find((item) => item.key === typed.projectKey) ?? null)
      : project
    : null;
  const fromList = target !== null && target.id === projectId && cached;
  const wantsSearch = target !== null && !fromList;
  const searching = useSettled(wantsSearch, taskSearchDelay);
  const search = useWorkspaceTasks(searching ? (target?.workspace_id ?? null) : null, {
    assignee: "any",
    status: "all",
    limit: 1000,
  });

  const own = target !== null && target.id === projectId;
  const matched = useMemo(() => {
    if (!typed || !target) return [];
    const tasks = fromList ? listed : search.tasks.filter((task) => task.project_id === target.id);
    return matchTaskSuggestions(tasks, typed.query);
  }, [typed, target, fromList, listed, search.tasks]);
  const items = matched.flatMap((task) => {
    const key = task.task_key ?? (target?.key ? `${target.key}-${task.number}` : null);
    if (!own && !key) return [];
    return [
      {
        id: task.id,
        hint: key ?? `#${task.number}`,
        label: task.title,
        detail: statusLabel({ id: task.status, name: task.status_name ?? "" } as TaskStatusDefinition),
        text: `${own ? `#${task.number}` : key} `,
      },
    ];
  });

  return {
    label: t("suggestions.label"),
    emptyLabel: t("suggestions.empty"),
    pendingLabel: t("suggestions.searching"),
    pending: wantsSearch && (!searching || search.isPending),
    items,
    match: (text) => {
      const found = typedTaskReference(text);
      if (!found) return null;
      // A key of no project the reader can see is no reference ("COVID-19"): nothing to offer.
      if (found.projectKey && !projects.some((item) => item.key === found.projectKey)) return null;
      return { start: found.index, query: found.text };
    },
    onQueryChange: (query) => setTyped(query === null ? null : typedTaskReference(query)),
  };
}
