import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/shared/api";

const projectKey = (projectId: string | null, name: string) => ["projects", projectId, name] as const;
const repositoryKey = (workspaceId: string | null) => ["workspaces", workspaceId, "github-repositories"] as const;
const webhookKey = (workspaceId: string | null) => ["workspaces", workspaceId, "github-webhook"] as const;

/** A list and whether it is still on its way: until it has come, an empty list does not mean there is none. */
export type LoadedList<T> = { items: T[]; loading: boolean };

function useList<T>(key: readonly unknown[], load: () => Promise<T[]>, enabled: boolean): LoadedList<T> {
  const query = useQuery({ queryKey: key, queryFn: load, enabled });
  return { items: query.data ?? [], loading: query.isLoading };
}

export function useGitHubRepositories(workspaceId: string | null) {
  return useList(repositoryKey(workspaceId), () => api.githubRepositories(workspaceId ?? ""), Boolean(workspaceId));
}

export function useGitHubEvents(projectId: string | null) {
  return useList(projectKey(projectId, "github-events"), () => api.githubEvents(projectId ?? ""), Boolean(projectId));
}

export function useWebhookEndpoints(projectId: string | null) {
  return useList(
    projectKey(projectId, "webhook-endpoints"),
    () => api.webhookEndpoints(projectId ?? ""),
    Boolean(projectId),
  );
}

export function useNotificationChannels(projectId: string | null) {
  return useList(
    projectKey(projectId, "notification-channels"),
    () => api.notificationChannels(projectId ?? ""),
    Boolean(projectId),
  );
}

export function useLinkRepository(workspaceId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.createGitHubRepository(workspaceId ?? "", body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: repositoryKey(workspaceId) }),
  });
}

export function useDeleteRepository(workspaceId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (repositoryId: string) => api.deleteGitHubRepository(workspaceId ?? "", repositoryId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: repositoryKey(workspaceId) }),
  });
}

/** The organization's own GitHub webhook URL (organization admins only; the secret is never read back). */
export function useGitHubWebhook(workspaceId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: webhookKey(workspaceId),
    queryFn: () => api.githubWebhook(workspaceId ?? ""),
    enabled: Boolean(workspaceId) && enabled,
  });
}

/** Makes the organization's webhook secret, or replaces it; the answer is the only time it is shown. */
export function useRotateGitHubWebhookSecret(workspaceId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.rotateGitHubWebhookSecret(workspaceId ?? ""),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: webhookKey(workspaceId) }),
  });
}

export function useCreateWebhookEndpoint(projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.createWebhookEndpoint(projectId ?? "", body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: projectKey(projectId, "webhook-endpoints") }),
  });
}

export function useCreateNotificationChannel(projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.createNotificationChannel(projectId ?? "", body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: projectKey(projectId, "notification-channels") }),
  });
}

export function useDeleteWebhookEndpoint(projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (endpointId: string) => api.deleteWebhookEndpoint(projectId ?? "", endpointId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: projectKey(projectId, "webhook-endpoints") }),
  });
}

export function useDeleteNotificationChannel(projectId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (channelId: string) => api.deleteNotificationChannel(projectId ?? "", channelId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: projectKey(projectId, "notification-channels") }),
  });
}
