import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { projectListKey } from "@/entities/project";
import { api, type OnboardingState, workspaceQueryKey, workspaceSegment } from "@/shared/api";

export const onboardingKey = (workspaceId: string | null) =>
  workspaceQueryKey(workspaceId, workspaceSegment.onboarding);

/** Where the organization and the signed-in member are in the first-run setup. */
export function useOnboarding(workspaceId: string | null) {
  const query = useQuery({
    queryKey: onboardingKey(workspaceId),
    queryFn: () => api.onboarding(workspaceId ?? ""),
    enabled: Boolean(workspaceId),
    // A failed load is not tried again each time a part that reads it appears: the router would go back to the
    // loading screen and forth for ever. Without the state the app works as if everything were set up.
    retryOnMount: false,
  });
  return { onboarding: query.data ?? null, isPending: query.isPending && Boolean(workspaceId) };
}

function useOnboardingMutation(
  workspaceId: string | null,
  call: (workspaceId: string) => Promise<OnboardingState>,
  meta?: { handlesError: true },
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => call(workspaceId ?? ""),
    meta,
    onSuccess: (state) => queryClient.setQueryData(onboardingKey(workspaceId), state),
  });
}

/** The walk-through shows a failure next to its buttons. */
export const useCompleteOnboarding = (workspaceId: string | null) =>
  useOnboardingMutation(workspaceId, api.completeOnboarding, { handlesError: true });
export const useDismissChecklist = (workspaceId: string | null) =>
  useOnboardingMutation(workspaceId, api.dismissChecklist);
export const useMarkWelcomed = (workspaceId: string | null) => useOnboardingMutation(workspaceId, api.markWelcomed);

/**
 * Deletes the sample project; the project list (and anything open from it) reloads. A failure shows in the app's
 * toast, unless the caller shows it itself (`meta`).
 */
export function useRemoveSampleProject(workspaceId: string | null, meta?: { handlesError: true }) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.removeSampleProject(workspaceId ?? ""),
    meta,
    onSuccess: async (state) => {
      queryClient.setQueryData(onboardingKey(workspaceId), state);
      await queryClient.invalidateQueries({ queryKey: projectListKey(workspaceId) });
    },
  });
}
