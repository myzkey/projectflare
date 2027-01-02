import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, projectQueryKey, projectSegment, taskTimelineKey } from "@/shared/api";

/** Posts a comment; the task's timeline and the project's notifications are reloaded. */
export function useCreateComment(taskId: string | null, projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => api.createComment(taskId ?? "", body),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: taskTimelineKey(projectId, taskId) }),
        queryClient.invalidateQueries({ queryKey: projectQueryKey(projectId, projectSegment.notifications) }),
      ]),
  });
}

/** Changes the text of a comment the user wrote and reloads the task's timeline. */
export function useUpdateComment(taskId: string | null, projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ commentId, body }: { commentId: string; body: string }) =>
      api.updateComment(taskId ?? "", commentId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: taskTimelineKey(projectId, taskId) }),
  });
}

/** Gives or takes back the user's reaction to a comment, then reloads the task's timeline. */
export function useReactToComment(taskId: string | null, projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ commentId, content, give }: { commentId: string; content: string; give: boolean }) =>
      api.reactToComment(taskId ?? "", commentId, content, give),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: taskTimelineKey(projectId, taskId) }),
  });
}
