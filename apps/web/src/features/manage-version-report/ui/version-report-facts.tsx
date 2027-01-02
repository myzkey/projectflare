import { CodeBlock, DescriptionList, LinkChip, Stack } from "@projectflare/ui";
import { ExternalLink } from "lucide-react";
import type { VersionReportOverview } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { manageVersionReportNs } from "../i18n";
import { reportText } from "../model/report-text";

/** What is sent and how it is handled, in full. */
const docsUrl = "https://github.com/myzkey/projectflare/blob/main/docs/operations.md#version-report";

/**
 * What someone must know before saying yes, and can read again afterwards: what is sent, where, how often, how
 * long it is kept and how to stop, with the very body of this installation's report.
 */
export function VersionReportFacts({ report }: { report: VersionReportOverview }) {
  const { t } = useAppTranslation(manageVersionReportNs);
  return (
    <Stack gap="sm">
      <DescriptionList
        items={[
          { label: t("whatLabel"), value: t("whatValue") },
          { label: t("destinationLabel"), value: report.destination ?? t("destinationNone") },
          { label: t("frequencyLabel"), value: t("frequencyValue") },
          { label: t("retentionLabel"), value: t("retentionValue") },
          { label: t("stopLabel"), value: t("stopValue") },
        ]}
      />
      {report.payload && (
        <CodeBlock label={t("payloadLabel")}>{reportText(report.payload, t("idPlaceholder"))}</CodeBlock>
      )}
      <div>
        <LinkChip href={docsUrl} icon={<ExternalLink />}>
          {t("details")}
        </LinkChip>
      </div>
    </Stack>
  );
}
