import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type TaskDependencyEdge, projectQueryKey, projectSegment } from "@/shared/api";

const none: TaskDependencyEdge[] = [];
const dependencyKey = (projectId: string | null) => projectQueryKey(projectId, projectSegment.dependencies);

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
    // The tasks around a task, read without the project's list, carry its dependencies' tasks too.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: dependencyKey(projectId) }),
        queryClient.invalidateQueries({ queryKey: projectQueryKey(projectId, projectSegment.taskRelatives) }),
      ]),
  });
}
