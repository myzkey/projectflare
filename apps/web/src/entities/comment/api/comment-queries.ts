import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api";

/** Posts a comment; the task's timeline and the project's notifications are reloaded. */
export function useCreateComment(taskId: string | null, projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => api.createComment(taskId ?? "", body),
    onSuccess: () =>
      Promise.all([
        // The task's timeline (comments and changes together).
        queryClient.invalidateQueries({ queryKey: ["projects", projectId, "task-timeline", taskId] }),
        queryClient.invalidateQueries({ queryKey: ["projects", projectId, "notifications"] }),
      ]),
  });
}

/** Changes the text of a comment the user wrote and reloads the task's timeline. */
export function useUpdateComment(taskId: string | null, projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ commentId, body }: { commentId: string; body: string }) =>
      api.updateComment(taskId ?? "", commentId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["projects", projectId, "task-timeline", taskId] }),
  });
}
