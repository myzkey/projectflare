import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type TaskDependencyEdge } from "@/shared/api";

const none: TaskDependencyEdge[] = [];
const dependencyKey = (projectId: string | null) => ["projects", projectId, "dependencies"] as const;

/** The project's dependencies, the two tasks of each: their titles are in the project's list of tasks. */
export function useDependencies(projectId: string | null) {
  const query = useQuery({
    queryKey: dependencyKey(projectId),
    queryFn: () => api.projectDependencies(projectId ?? ""),
    enabled: Boolean(projectId),
  });
  return query.data ?? none;
}

/** `taskId` waits for `dependsOnTaskId` to finish. */
export function useCreateDependency(projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, dependsOnTaskId }: { taskId: string; dependsOnTaskId: string }) =>
      api.createDependency(taskId, dependsOnTaskId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: dependencyKey(projectId) }),
  });
}
