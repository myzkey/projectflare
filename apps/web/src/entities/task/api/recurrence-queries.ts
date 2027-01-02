import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  api,
  type Recurrence,
  type RecurrenceBody,
  type RecurrenceRule,
  projectQueryKey,
  projectSegment,
} from "@/shared/api";

const none: Recurrence[] = [];

const recurrencesKey = (projectId: string | null) => projectQueryKey(projectId, projectSegment.recurrences);

/** The project's recurring tasks, each with its latest run. */
export function useRecurrences(projectId: string | null) {
  const query = useQuery({
    queryKey: recurrencesKey(projectId),
    queryFn: () => api.recurrences(projectId ?? ""),
    enabled: Boolean(projectId),
  });
  return { recurrences: query.data ?? none, isPending: query.isPending };
}

/** A recurrence's latest runs, newest first (loaded when `enabled`, e.g. while its history is open). */
export function useRecurrenceRuns(projectId: string, recurrenceId: string | null) {
  const query = useQuery({
    queryKey: [...recurrencesKey(projectId), recurrenceId, "runs"],
    queryFn: () => api.recurrenceRuns(projectId, recurrenceId ?? ""),
    enabled: Boolean(recurrenceId),
  });
  return { runs: query.data ?? [], isPending: query.isPending };
}

/** The recurrence that made a task, for its details; null for any other task. */
export function useTaskRecurrence(taskId: string | null, source: string | null | undefined) {
  const query = useQuery({
    queryKey: ["task-recurrence", taskId],
    queryFn: () => api.taskRecurrence(taskId ?? ""),
    // Only tasks a recurrence made can have one: the others ask nothing.
    enabled: Boolean(taskId) && source === "recurrence",
    staleTime: 5 * 60 * 1000,
  });
  return query.data ?? null;
}

/** Adding, changing, pausing, resuming and removing recurrences; each reloads the list. */
export function useRecurrenceMutations(projectId: string) {
  const queryClient = useQueryClient();
  // The recurrence dialog and settings say what went wrong in their own words.
  const handled = { handlesError: true };
  const refresh = () => queryClient.invalidateQueries({ queryKey: recurrencesKey(projectId) });
  return {
    create: useMutation({
      meta: handled,
      mutationFn: (body: RecurrenceBody & { template_id: string; rule: RecurrenceRule; timezone: string }) =>
        api.createRecurrence(projectId, body),
      onSuccess: refresh,
    }),
    update: useMutation({
      meta: handled,
      mutationFn: ({ recurrenceId, ...body }: RecurrenceBody & { recurrenceId: string }) =>
        api.updateRecurrence(projectId, recurrenceId, body),
      onSettled: refresh,
    }),
    pause: useMutation({
      meta: handled,
      mutationFn: (recurrenceId: string) => api.pauseRecurrence(projectId, recurrenceId),
      onSettled: refresh,
    }),
    resume: useMutation({
      meta: handled,
      mutationFn: (recurrenceId: string) => api.resumeRecurrence(projectId, recurrenceId),
      onSettled: refresh,
    }),
    remove: useMutation({
      meta: handled,
      mutationFn: (recurrenceId: string) => api.deleteRecurrence(projectId, recurrenceId),
      onSuccess: refresh,
    }),
  };
}
