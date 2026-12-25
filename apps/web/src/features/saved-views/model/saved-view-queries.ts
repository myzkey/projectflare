import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { projectKey } from "@/entities/task";
import { api, type SavedView, type SavedViewBody } from "@/shared/api";

const none: SavedView[] = [];

export const savedViewsKey = (projectId: string | null) => [...projectKey(projectId), "views"] as const;

/** The project's views that the user may open: their own and the shared ones. */
export function useSavedViews(projectId: string | null) {
  const query = useQuery({
    queryKey: savedViewsKey(projectId),
    queryFn: () => api.savedViews(projectId ?? ""),
    enabled: Boolean(projectId),
  });
  return { views: query.data ?? none, isPending: query.isPending };
}

/** Saving, changing, ordering and removing views; each reloads the list. */
export function useSavedViewMutations(projectId: string | null) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: savedViewsKey(projectId) });
  const id = projectId ?? "";
  return {
    create: useMutation({
      mutationFn: (body: Parameters<typeof api.createSavedView>[1]) => api.createSavedView(id, body),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ viewId, ...body }: SavedViewBody & { viewId: string }) => api.updateSavedView(id, viewId, body),
      onSettled: refresh,
    }),
    reorder: useMutation({
      mutationFn: ({ shared, ids }: { shared: boolean; ids: string[] }) => api.reorderSavedViews(id, shared, ids),
      onSettled: refresh,
    }),
    remove: useMutation({
      mutationFn: (viewId: string) => api.deleteSavedView(id, viewId),
      onSuccess: refresh,
    }),
  };
}
