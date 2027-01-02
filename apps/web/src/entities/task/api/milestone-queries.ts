import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { milestonesQuery } from "./task-references";
import { api, type Milestone, projectKey } from "@/shared/api";

const none: Milestone[] = [];

/** The project's milestones, by due date (undated last), with how many of their tasks are done. */
export function useMilestones(projectId: string | null) {
  const query = useQuery({ ...milestonesQuery(projectId), enabled: Boolean(projectId) });
  return { milestones: query.data ?? none, isPending: query.isPending };
}

/**
 * Adding, changing and removing milestones. Each refreshes the whole project: its tasks show their milestone's name
 * and date.
 */
export function useMilestoneMutations(projectId: string | null) {
  const queryClient = useQueryClient();
  // The milestone settings say what went wrong in their own words.
  const handled = { handlesError: true };
  const refresh = () => queryClient.invalidateQueries({ queryKey: projectKey(projectId) });
  const id = projectId ?? "";
  return {
    create: useMutation({
      meta: handled,
      mutationFn: (body: { name: string; dueOn: string | null }) => api.createMilestone(id, body),
      onSuccess: refresh,
    }),
    update: useMutation({
      meta: handled,
      mutationFn: ({ milestoneId, ...body }: { milestoneId: string; name?: string; dueOn?: string | null }) =>
        api.updateMilestone(id, milestoneId, body),
      onSettled: refresh,
    }),
    remove: useMutation({
      meta: handled,
      mutationFn: (milestoneId: string) => api.deleteMilestone(id, milestoneId),
      onSuccess: refresh,
    }),
  };
}
