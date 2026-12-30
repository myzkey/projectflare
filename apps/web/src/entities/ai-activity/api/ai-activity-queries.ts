import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type AiSessionQuery, ApiError, api, projectQueryKey, projectSegment } from "@/shared/api";

const aiActivityKey = (projectId: string | null) => projectQueryKey(projectId, projectSegment.aiActivity);
/** A task's linked activities: by task, since a task's page may not know its project's key yet. */
const taskActivitiesKey = (taskId: string | null) => ["ai-activity", "task", taskId] as const;

/** How often an open page reads the sessions again: reports come every few minutes, not every second. */
const aiActivityPollMs = 60_000;

/** Whether the project shares AI Activity (its viewers and up may read it). */
export function useAiActivitySettings(projectId: string | null) {
  const query = useQuery({
    queryKey: [...aiActivityKey(projectId), "settings"],
    queryFn: () => api.aiActivitySettings(projectId ?? ""),
    enabled: Boolean(projectId),
  });
  return { settings: query.data ?? null, isPending: query.isPending, error: query.error };
}

/** Turns sharing on or off (the project's admins). */
export function useUpdateAiActivitySettings(projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => api.updateAiActivitySettings(projectId ?? "", enabled),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: aiActivityKey(projectId) }),
  });
}

/** Deletes AI Activity: `{ sessionId }` one session, `"mine"` one's own, `"all"` everyone's (admins). */
export function useDeleteAiActivity(projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (target: { sessionId: string } | "mine" | "all") =>
      target === "mine"
        ? api.deleteMyAiActivity(projectId ?? "")
        : target === "all"
          ? api.deleteAllAiActivity(projectId ?? "")
          : api.deleteAiSession(projectId ?? "", target.sessionId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: aiActivityKey(projectId) }),
  });
}

/** The activities linked to a task, for its page; none when they cannot be read. */
export function useTaskAiActivities(taskId: string | null) {
  const query = useQuery({
    queryKey: taskActivitiesKey(taskId),
    queryFn: () => api.taskAiActivities(taskId ?? ""),
    enabled: Boolean(taskId),
    retry: false,
  });
  return { activities: query.data?.items ?? [] };
}

/** Links an activity to a task of its project, or removes the link (`unlink`). */
export function useLinkAiActivityTask(projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { activityId: string; taskId: string; unlink?: boolean }): Promise<unknown> =>
      input.unlink
        ? api.unlinkAiActivityTask(projectId ?? "", input.activityId, input.taskId)
        : api.linkAiActivityTask(projectId ?? "", input.activityId, input.taskId),
    onSuccess: (_result, input) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: aiActivityKey(projectId) }),
        queryClient.invalidateQueries({ queryKey: taskActivitiesKey(input.taskId) }),
      ]),
  });
}

/** A project's sessions, the latest started first, a page at a time; read again every minute while shown. */
export function useAiSessions(projectId: string | null, filter: AiSessionQuery) {
  const query = useInfiniteQuery({
    queryKey: [...aiActivityKey(projectId), "sessions", filter],
    queryFn: ({ pageParam }) => api.aiSessions(projectId ?? "", filter, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => (page.has_more ? page.next_cursor : null),
    enabled: Boolean(projectId),
    refetchInterval: aiActivityPollMs,
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
  });
  return {
    sessions: query.data?.pages.flatMap((page) => page.items) ?? [],
    hasMore: query.hasNextPage,
    loadMore: () => void query.fetchNextPage(),
    isPending: query.isPending,
    isFetching: query.isFetching,
    error: query.error,
    updatedAt: query.dataUpdatedAt,
    refresh: () => void query.refetch(),
  };
}

/** A session's activities, the latest ended first: read when the session is opened. */
export function useAiActivities(projectId: string | null, sessionId: string, enabled: boolean) {
  const query = useInfiniteQuery({
    queryKey: [...aiActivityKey(projectId), "activities", sessionId],
    queryFn: ({ pageParam }) => api.aiActivities(projectId ?? "", sessionId, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => (page.has_more ? page.next_cursor : null),
    enabled: Boolean(projectId) && enabled,
  });
  return {
    activities: query.data?.pages.flatMap((page) => page.items) ?? [],
    hasMore: query.hasNextPage,
    loadMore: () => void query.fetchNextPage(),
    isPending: query.isPending,
    isError: query.isError,
  };
}
