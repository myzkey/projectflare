import { Button, DescriptionList, Inline, Panel, Stack, Switch, Text } from "@projectflare/ui";
import { Radio } from "lucide-react";
import type { VersionReportOverview } from "@/shared/api";
import { useAppTranslation, useLocale } from "@/shared/i18n";
import { formatDate, notify } from "@/shared/lib";
import { useRenewVersionReportId, useSetVersionReport, useVersionReport } from "../api/version-report-queries";
import { manageVersionReportNs } from "../i18n";
import { VersionReportFacts } from "./version-report-facts";

const resultKeys = {
  sent: "result.sent",
  rejected: "result.rejected",
  redirected: "result.redirected",
  rate_limited: "result.rateLimited",
  unavailable: "result.unavailable",
  unreachable: "result.unreachable",
} as const;

/** Why nothing can be sent, in words; null when nothing stands in the way. */
function useBlockedText() {
  const { t } = useAppTranslation(manageVersionReportNs);
  return (blockedBy: VersionReportOverview["blockedBy"]) => {
    switch (blockedBy) {
      case null:
      case "managed":
        return null;
      case "forced_off":
        return t("blocked.forcedOff");
      case "no_destination":
        return t("blocked.noDestination");
      case "invalid_destination":
        return t("blocked.invalidDestination");
      case "build":
        return t("blocked.build");
      default:
        return t("blocked.unreportable", { field: blockedBy });
    }
  };
}

/**
 * The opt-in version report in the System settings: a switch of its own, apart from the update check, with what
 * is sent, where, how often, how long it is kept and how to stop. Off until an admin turns it on.
 */
export function VersionReportPanel() {
  const { t } = useAppTranslation(manageVersionReportNs);
  const { locale } = useLocale();
  const blockedText = useBlockedText();
  const { report, refused, failed } = useVersionReport();
  const setChoice = useSetVersionReport();
  const renewId = useRenewVersionReportId();
  const on = report?.choice === "on";
  const blocked = report ? blockedText(report.blockedBy) : null;
  const managed = report?.blockedBy === "managed";
  const state = !report
    ? null
    : on
      ? t(report.sending ? "stateOn" : "stateBlocked")
      : t(report.choice === "off" ? "stateOff" : "stateUnchosen");

  return (
    <Panel
      icon={<Radio />}
      title={t("title")}
      actions={
        report &&
        !managed && (
          <Switch
            label={t("switchLabel")}
            checked={on}
            // A yes is taken only while a report can really be sent; a no always.
            disabled={setChoice.isPending || (!on && report.blockedBy !== null)}
            onChange={(next) =>
              setChoice.mutate(next, {
                onSuccess: () => notify.success(t(next ? "turnedOn" : "turnedOff")),
                onError: () => notify.error(t("saveFailed")),
              })
            }
          />
        )
      }
    >
      <Stack gap="sm">
        <Text size="sm" tone="subtle">
          {t("help")}
        </Text>
        {refused && <Text tone="muted">{t("notAvailable")}</Text>}
        {failed && (
          <Text size="sm" tone="danger">
            {t("loadFailed")}
          </Text>
        )}
        {managed && (
          <Text size="sm" tone="muted">
            {t("managed")}
          </Text>
        )}
        {report && !managed && (
          <>
            <Text weight="medium">{state}</Text>
            {blocked && (
              <Text size="sm" tone="warning">
                {blocked}
              </Text>
            )}
            <VersionReportFacts report={report} />
            {report.instanceId && (
              <Stack gap="xs">
                <DescriptionList
                  items={[
                    { label: t("idLabel"), value: report.instanceId },
                    ...(on && report.sending && report.nextSendAt
                      ? [{ label: t("nextLabel"), value: formatDate(report.nextSendAt, locale) }]
                      : []),
                    ...(report.lastAttemptAt && report.lastResult
                      ? [
                          {
                            label: t("lastLabel"),
                            value: `${formatDate(report.lastAttemptAt, locale)} · ${t(resultKeys[report.lastResult])}`,
                          },
                        ]
                      : []),
                  ]}
                />
                <Text size="sm" tone="muted">
                  {t("idHelp")}
                </Text>
                <Inline gap="sm">
                  <Button
                    variant="secondary"
                    disabled={renewId.isPending}
                    onClick={() =>
                      renewId.mutate(undefined, {
                        onSuccess: () => notify.success(t("newIdDone")),
                        onError: () => notify.error(t("saveFailed")),
                      })
                    }
                  >
                    {t("newId")}
                  </Button>
                </Inline>
              </Stack>
            )}
          </>
        )}
      </Stack>
    </Panel>
  );
}
