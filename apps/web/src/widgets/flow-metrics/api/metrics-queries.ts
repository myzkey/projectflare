import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api, projectQueryKey, projectSegment } from "@/shared/api";

/** Flow metrics over the last `days` days; the previous period stays on screen while another loads. */
export function useProjectMetrics(projectId: string | null, days: number) {
  const query = useQuery({
    queryKey: [...projectQueryKey(projectId, projectSegment.metrics), days] as const,
    queryFn: () => api.projectMetrics(projectId ?? "", days),
    enabled: Boolean(projectId),
    placeholderData: keepPreviousData,
  });
  return { metrics: query.data ?? null, isPending: query.isPending };
}
