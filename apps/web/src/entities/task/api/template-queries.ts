import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { projectKey } from "./task-queries";
import { api, type TaskTemplate, type TaskTemplateBody } from "@/shared/api";

const none: TaskTemplate[] = [];

export const taskTemplatesKey = (projectId: string | null) => [...projectKey(projectId), "task-templates"] as const;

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
  const refresh = () => queryClient.invalidateQueries({ queryKey: taskTemplatesKey(projectId) });
  const id = projectId ?? "";
  return {
    create: useMutation({
      mutationFn: (body: TaskTemplateBody & { name: string }) => api.createTaskTemplate(id, body),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ templateId, ...body }: TaskTemplateBody & { templateId: string }) =>
        api.updateTaskTemplate(id, templateId, body),
      onSettled: refresh,
    }),
    reorder: useMutation({
      mutationFn: (ids: string[]) => api.reorderTaskTemplates(id, ids),
      onSettled: refresh,
    }),
    remove: useMutation({
      mutationFn: (templateId: string) => api.deleteTaskTemplate(id, templateId),
      onSuccess: refresh,
    }),
  };
}
