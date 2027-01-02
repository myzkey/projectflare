import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type SavedView, type SavedViewBody, projectQueryKey, projectSegment } from "@/shared/api";

const none: SavedView[] = [];

const savedViewsKey = (projectId: string | null) => projectQueryKey(projectId, projectSegment.views);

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
  // The view dialog and menu say what went wrong in their own words.
  const handled = { handlesError: true };
  const refresh = () => queryClient.invalidateQueries({ queryKey: savedViewsKey(projectId) });
  const id = projectId ?? "";
  return {
    create: useMutation({
      meta: handled,
      mutationFn: (body: Parameters<typeof api.createSavedView>[1]) => api.createSavedView(id, body),
      onSuccess: refresh,
    }),
    update: useMutation({
      meta: handled,
      mutationFn: ({ viewId, ...body }: SavedViewBody & { viewId: string }) => api.updateSavedView(id, viewId, body),
      onSettled: refresh,
    }),
    reorder: useMutation({
      meta: handled,
      mutationFn: ({ shared, ids }: { shared: boolean; ids: string[] }) => api.reorderSavedViews(id, shared, ids),
      onSettled: refresh,
    }),
    remove: useMutation({
      meta: handled,
      mutationFn: (viewId: string) => api.deleteSavedView(id, viewId),
      onSuccess: refresh,
    }),
  };
}
