import { useQueryState } from "nuqs";
import { useTaskStatuses, useTaskTemplates, useTaskWithDescription } from "@/entities/task";
import { initialTaskValues } from "./initial-values";

/**
 * What the task form starts from: the task edited, or for a new task the one copied, a template, and what the URL
 * asks for; and the values the form starts with from those.
 */
export function useTaskFormSource(props: { projectId: string | null; taskId: string | null }, copySuffix: string) {
  const statuses = useTaskStatuses(props.projectId);
  // "Add subtask" opens this page with ?parent=<task id>.
  const [parentParam] = useQueryState("parent");
  // "Add task" on a board column opens it with ?status=<status id>.
  const [statusParam] = useQueryState("status");
  // "Duplicate" opens it with ?from=<task id>: a new task that starts as a copy of that one.
  const [fromParam] = useQueryState("from");
  // A project template fills a new task (?template=<id>, or chosen at the top of the form).
  const [templateParam, setTemplateParam] = useQueryState("template");
  const { templates } = useTaskTemplates(props.taskId ? null : props.projectId);
  const template = templates.find((item) => item.id === templateParam) ?? null;
  // The quick add's "Open the full form" brings the title typed there.
  const [titleParam] = useQueryState("title");
  // The list has no descriptions: the task edited (or copied) is read on its own too, and the description editor
  // starts again with it when that comes (unless something was typed in it first).
  const editing = useTaskWithDescription(props.projectId, props.taskId);
  const copying = useTaskWithDescription(props.projectId, props.taskId ? null : fromParam);
  const task = props.taskId ? editing.task : null;
  const source = !task && fromParam ? copying.task : null;
  const descriptionPending = task ? editing.descriptionPending : source ? copying.descriptionPending : false;
  const initial = initialTaskValues({
    task,
    source,
    firstStatus: statuses[0]?.id,
    status: statuses.some((status) => status.id === statusParam) ? statusParam : null,
    parentTaskId: parentParam,
    title: titleParam,
    template,
    copySuffix,
  });
  return {
    statuses,
    task,
    /** The task edited is still loading. */
    taskPending: editing.isPending,
    descriptionPending,
    initial,
    /** Everything the form starts with has come: a draft is compared with it. */
    ready:
      statuses.length > 0 &&
      (props.taskId ? Boolean(task) : !fromParam || Boolean(source) || !copying.isPending) &&
      !descriptionPending,
    parentParam,
    templates,
    template,
    /** Names the chosen template in the URL (null: none). */
    setTemplateParam: (id: string | null) => void setTemplateParam(id),
  };
}
