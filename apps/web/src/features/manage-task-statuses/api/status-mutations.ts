import { useMutation, useQueryClient } from "@tanstack/react-query";
import { forgetTaskListCursor } from "@/entities/task";
import { api, type TaskStatusBody, type TaskStatusDefinition, projectKey } from "@/shared/api";

export function useCreateTaskStatus(projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: TaskStatusBody & { name: string }) => api.createTaskStatus(projectId ?? "", body),
    // The status settings say what went wrong in their own words.
    meta: { handlesError: true },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: projectKey(projectId) }),
  });
}

/**
 * A status moved or changed is read again with the whole task list: the list's order starts with each task's status
 * place, which the list's changes (only the tasks written) cannot tell.
 */
export function useUpdateTaskStatus(projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ status, patch }: { status: TaskStatusDefinition; patch: Partial<TaskStatusDefinition> }) =>
      api.updateTaskStatus(projectId ?? "", status.id, taskStatusBodyOf(patch)),
    meta: { handlesError: true },
    onSuccess: () => {
      forgetTaskListCursor(queryClient, projectId);
      return queryClient.invalidateQueries({ queryKey: projectKey(projectId) });
    },
  });
}

/** A change of a status as the dialog holds it (the status's own fields) as the API takes it. */
function taskStatusBodyOf(patch: Partial<TaskStatusDefinition>): TaskStatusBody {
  return {
    name: patch.name,
    color: patch.color,
    position: patch.position,
    isDone: patch.is_done,
    isArchived: patch.is_archived,
    isReview: patch.is_review,
  };
}
