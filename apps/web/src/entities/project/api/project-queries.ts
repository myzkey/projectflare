import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Project } from "@/shared/api";
import { useProjectId } from "@/shared/routing";

const none: Project[] = [];

/** The signed-in user and their (first) workspace. */
export function useSession() {
  const query = useQuery({
    queryKey: ["session"],
    queryFn: async () => {
      const [me, workspaces] = await Promise.all([api.me(), api.workspaces()]);
      return { me, workspace: workspaces[0] ?? null };
    },
    staleTime: Number.POSITIVE_INFINITY,
  });
  return { me: query.data?.me ?? null, workspace: query.data?.workspace ?? null, isPending: query.isPending };
}

export const projectListKey = (workspaceId: string | null) => ["workspaces", workspaceId, "projects"] as const;

export function useProjects() {
  const { workspace } = useSession();
  const workspaceId = workspace?.id ?? null;
  const query = useQuery({
    queryKey: projectListKey(workspaceId),
    queryFn: () => api.projects(workspaceId ?? ""),
    enabled: Boolean(workspaceId),
  });
  return { projects: query.data ?? none, isPending: Boolean(workspaceId) && query.isPending };
}

/** The project named in the URL. */
export function useCurrentProject() {
  const projectId = useProjectId();
  const { projects } = useProjects();
  return projects.find((project) => project.id === projectId) ?? null;
}

export function useCreateProject() {
  const queryClient = useQueryClient();
  const { workspace } = useSession();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.createProject(workspace?.id ?? "", body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: projectListKey(workspace?.id ?? null) }),
  });
}
