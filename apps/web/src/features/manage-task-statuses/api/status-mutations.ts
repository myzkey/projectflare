import { useMutation, useQueryClient } from "@tanstack/react-query";
import { forgetTaskListCursor, projectKey } from "@/entities/task";
import { api, type TaskStatusDefinition } from "@/shared/api";

export function useCreateTaskStatus(projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.createTaskStatus(projectId ?? "", body),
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
      api.updateTaskStatus(projectId ?? "", status.id, patch),
    onSuccess: () => {
      forgetTaskListCursor(queryClient, projectId);
      return queryClient.invalidateQueries({ queryKey: projectKey(projectId) });
    },
  });
}
