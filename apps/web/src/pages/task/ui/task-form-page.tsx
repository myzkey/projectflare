import { useEffect } from "react";
import { usePermissions } from "@/entities/project";
import { TaskForm } from "@/features/edit-task";
import { navigate } from "@/shared/routing";

/**
 * The page for a new task (no `taskId`) or for editing one. Someone who may not edit the project's tasks (a viewer)
 * who opens it by its address goes to the task, or to the task list, instead: the form would only be refused on save.
 * Until the project's role is known nothing is shown.
 */
export function TaskFormPage(props: { projectId: string | null; taskId: string | null }) {
  const { projectRole, canEdit } = usePermissions(props.projectId);
  const readOnly = projectRole !== null && !canEdit;
  useEffect(() => {
    if (!readOnly || !props.projectId) return;
    navigate(
      { view: props.taskId ? "task" : "tasks", projectId: props.projectId, taskId: props.taskId },
      { replace: true },
    );
  }, [readOnly, props.projectId, props.taskId]);
  if (!canEdit) return null;
  return <TaskForm key={props.taskId ?? "new"} projectId={props.projectId} taskId={props.taskId} />;
}
