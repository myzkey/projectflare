import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api, type TaskTimelineItem, projectQueryKey, projectSegment } from "@/shared/api";

const none: TaskTimelineItem[] = [];
const pageSize = 30;

/**
 * Under the project's key, so any task change (which invalidates the project) refreshes it; a new comment
 * refreshes the task's timeline key (taskKeys.timeline in entities/task) under it.
 */
const taskTimelineKey = (projectId: string | null, taskId: string | null, limit: number) =>
  [...projectQueryKey(projectId, projectSegment.taskTimeline), taskId, limit] as const;

/** A task's comments and changes, newest first; `loadMore` shows older ones. */
export function useTaskTimeline(projectId: string | null, taskId: string | null) {
  const [limit, setLimit] = useState(pageSize);
  const query = useQuery({
    queryKey: taskTimelineKey(projectId, taskId, limit),
    queryFn: () => api.taskTimeline(taskId ?? "", limit + 1),
    enabled: Boolean(taskId),
    placeholderData: (previous) => previous,
  });
  const items = query.data ?? none;
  return {
    items: items.slice(0, limit),
    hasMore: items.length > limit,
    loadMore: () => setLimit((current) => current + pageSize),
    isPending: query.isPending,
  };
}
