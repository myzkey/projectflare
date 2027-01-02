import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { categoriesQuery } from "./task-references";
import { api, type TaskCategory, projectKey } from "@/shared/api";

const none: TaskCategory[] = [];

/** The project's task categories, by name, with how many tasks each has. */
export function useCategories(projectId: string | null) {
  const query = useQuery({ ...categoriesQuery(projectId), enabled: Boolean(projectId) });
  return { categories: query.data ?? none, isPending: query.isPending };
}

/**
 * Adding, changing and removing categories. Each refreshes the whole project: its tasks show their category's name
 * and colour.
 */
export function useCategoryMutations(projectId: string | null) {
  const queryClient = useQueryClient();
  // The category settings say what went wrong in their own words.
  const handled = { handlesError: true };
  const refresh = () => queryClient.invalidateQueries({ queryKey: projectKey(projectId) });
  const id = projectId ?? "";
  return {
    create: useMutation({
      meta: handled,
      mutationFn: (body: { name: string; color?: string }) => api.createCategory(id, body),
      onSuccess: refresh,
    }),
    update: useMutation({
      meta: handled,
      mutationFn: ({ categoryId, ...body }: { categoryId: string; name?: string; color?: string }) =>
        api.updateCategory(id, categoryId, body),
      onSettled: refresh,
    }),
    remove: useMutation({
      meta: handled,
      mutationFn: (categoryId: string) => api.deleteCategory(id, categoryId),
      onSuccess: refresh,
    }),
  };
}
