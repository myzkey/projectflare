import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { api, ApiError, type Project } from "@/shared/api";
import { registerProjectSlugs, useProjectId } from "@/shared/routing";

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
  return {
    me: query.data?.me ?? null,
    workspace: query.data?.workspace ?? null,
    isPending: query.isPending,
    /** The server's error code when signing in failed, e.g. "access_not_configured". */
    errorCode: query.error instanceof ApiError ? query.error.code : null,
  };
}

export const projectListKey = (workspaceId: string | null) => ["workspaces", workspaceId, "projects"] as const;

export function useProjects() {
  const { workspace } = useSession();
  const workspaceId = workspace?.id ?? null;
  const query = useQuery({
    queryKey: projectListKey(workspaceId),
    queryFn: async () => {
      const projects = await api.projects(workspaceId ?? "");
      // URLs name projects by slug: routing learns them before any page sees the list.
      registerProjectSlugs(projects);
      return projects;
    },
    enabled: Boolean(workspaceId),
  });
  return { projects: query.data ?? none, isPending: Boolean(workspaceId) && query.isPending };
}

const lastProjectKey = "projectflare.last-project";

function readLastProject() {
  try {
    return localStorage.getItem(lastProjectKey);
  } catch {
    return null;
  }
}

/**
 * The project the app is working in. A project is always selected while there is one: the one in the path,
 * else the one opened last (pages such as the settings have no project in their path), else the first.
 */
export function useCurrentProject() {
  const projectId = useProjectId();
  const { projects } = useProjects();
  const inPath = projects.find((project) => project.id === projectId);
  useEffect(() => {
    if (!inPath) return;
    try {
      localStorage.setItem(lastProjectKey, inPath.id);
    } catch {
      // Storage may be unavailable (private mode); the first project is used instead.
    }
  }, [inPath]);
  const last = readLastProject();
  return inPath ?? projects.find((project) => project.id === last) ?? projects[0] ?? null;
}

export function useCreateProject() {
  const queryClient = useQueryClient();
  const { workspace } = useSession();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.createProject(workspace?.id ?? "", body),
    // The form explains a taken or invalid URL itself.
    meta: { handlesError: true },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: projectListKey(workspace?.id ?? null) }),
  });
}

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

/** Renames the organization; the session (which holds it) reloads. */
export function useUpdateWorkspace(workspaceId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string }) => api.updateWorkspace(workspaceId ?? "", body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["session"] }),
  });
}
