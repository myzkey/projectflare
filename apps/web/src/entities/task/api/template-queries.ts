import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type TaskTemplate, type TaskTemplateBody, projectQueryKey, projectSegment } from "@/shared/api";

const none: TaskTemplate[] = [];

const taskTemplatesKey = (projectId: string | null) => projectQueryKey(projectId, projectSegment.taskTemplates);

/** The project's task templates, in their order. */
export function useTaskTemplates(projectId: string | null) {
  const query = useQuery({
    queryKey: taskTemplatesKey(projectId),
    queryFn: () => api.taskTemplates(projectId ?? ""),
    enabled: Boolean(projectId),
  });
  return { templates: query.data ?? none, isPending: query.isPending };
}

/** Adding, changing, ordering and removing templates; each reloads the list. */
export function useTaskTemplateMutations(projectId: string | null) {
  const queryClient = useQueryClient();
  // The template dialog and settings say what went wrong in their own words.
  const handled = { handlesError: true };
  const refresh = () => queryClient.invalidateQueries({ queryKey: taskTemplatesKey(projectId) });
  const id = projectId ?? "";
  return {
    create: useMutation({
      meta: handled,
      mutationFn: (body: TaskTemplateBody & { name: string }) => api.createTaskTemplate(id, body),
      onSuccess: refresh,
    }),
    update: useMutation({
      meta: handled,
      mutationFn: ({ templateId, ...body }: TaskTemplateBody & { templateId: string }) =>
        api.updateTaskTemplate(id, templateId, body),
      onSettled: refresh,
    }),
    reorder: useMutation({
      meta: handled,
      mutationFn: (ids: string[]) => api.reorderTaskTemplates(id, ids),
      onSettled: refresh,
    }),
    remove: useMutation({
      meta: handled,
      mutationFn: (templateId: string) => api.deleteTaskTemplate(id, templateId),
      onSuccess: refresh,
    }),
  };
}
