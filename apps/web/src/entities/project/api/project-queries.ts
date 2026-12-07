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

/** Renames the organization or changes its URL name; the session (which holds it) reloads. */
/** Renames the signed-in user; names shown elsewhere (members, assignees, comments) reload too. */
export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string }) => api.updateMe(body),
    // The profile form shows its own message.
    meta: { handlesError: true },
    onSuccess: (me) => {
      queryClient.setQueryData<{ me: unknown; workspace: unknown }>(["session"], (current) =>
        current ? { ...current, me } : current,
      );
      return queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "session" });
    },
  });
}

export function useUpdateWorkspace(workspaceId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; slug: string }) => api.updateWorkspace(workspaceId ?? "", body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["session"] }),
  });
}
