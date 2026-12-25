import { useQuery } from "@tanstack/react-query";
import { projectKey } from "@/entities/task";
import { api } from "@/shared/api";

/** The project's report of the period [from, to) (ISO times). */
export function useProjectReport(projectId: string | null, from: string, to: string) {
  const query = useQuery({
    queryKey: [...projectKey(projectId), "report", from, to],
    queryFn: () => api.projectReport(projectId ?? "", from, to),
    enabled: Boolean(projectId),
  });
  return { report: query.data ?? null, isPending: query.isPending, isError: query.isError };
}
