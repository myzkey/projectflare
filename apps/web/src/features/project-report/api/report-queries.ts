import { useQuery } from "@tanstack/react-query";
import { api, projectQueryKey, projectSegment } from "@/shared/api";

/**
 * The project's report of the period [from, to) (ISO times), with the open tasks due before the day `dueBefore`
 * (YYYY-MM-DD): the page shows those overdue and due in the next period only.
 */
export function useProjectReport(projectId: string | null, from: string, to: string, dueBefore: string) {
  const query = useQuery({
    queryKey: [...projectQueryKey(projectId, projectSegment.report), from, to, dueBefore],
    queryFn: () => api.projectReport(projectId ?? "", from, to, dueBefore),
    enabled: Boolean(projectId),
  });
  return { report: query.data ?? null, isPending: query.isPending, isError: query.isError };
}
