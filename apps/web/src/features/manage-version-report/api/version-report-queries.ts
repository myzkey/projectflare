import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api, type VersionReportOverview } from "@/shared/api";

const versionReportKey = ["system", "version-report"] as const;

type Loaded = { report: VersionReportOverview | null; problem: "refused" | "failed" | null };

/**
 * The opt-in version report: the choice, the destination and the body that is sent. For the installation's admins;
 * `refused` says the signed-in person is not one. A load that fails is answered here and shown where the report is
 * (the panel says so, the walk-through leaves its step out), so it never reaches the app's toast as well.
 */
export function useVersionReport() {
  const query = useQuery({
    queryKey: versionReportKey,
    queryFn: (): Promise<Loaded> =>
      api.versionReport().then(
        (report) => ({ report, problem: null }),
        (error: unknown) => ({
          report: null,
          problem: error instanceof ApiError && (error.status === 403 || error.status === 404) ? "refused" : "failed",
        }),
      ),
  });
  return {
    report: query.data?.report ?? null,
    refused: query.data?.problem === "refused",
    failed: query.data?.problem === "failed",
  };
}

function useVersionReportMutation<Input>(call: (input: Input) => Promise<VersionReportOverview>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: call,
    // Whoever asks says what went wrong in its own words.
    meta: { handlesError: true },
    onSuccess: (report) => queryClient.setQueryData<Loaded>(versionReportKey, { report, problem: null }),
    onError: () => queryClient.invalidateQueries({ queryKey: versionReportKey }),
  });
}

/** Says yes or no to the report. */
export const useSetVersionReport = () => useVersionReportMutation((enabled: boolean) => api.setVersionReport(enabled));

/** Replaces the installation's id with a new random one. */
export const useRenewVersionReportId = () => useVersionReportMutation<void>(() => api.renewVersionReportId());
