import { Button, CodeBlock, Inline, LinkChip, Panel, Stack, Text } from "@projectflare/ui";
import { useMutation } from "@tanstack/react-query";
import { Copy, ExternalLink, Stethoscope } from "lucide-react";
import { ApiError, api } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { useCopyText } from "@/shared/lib";
import { shareDiagnosticsNs } from "../i18n";
import { shareableDiagnostics } from "../model/shareable-diagnostics";

const reportUrl = "https://github.com/myzkey/projectflare/issues/new/choose";

/**
 * The installation's diagnostics for a bug report: read when asked for, shown as they will be copied, and copied by
 * the reader. Nothing is sent anywhere from here.
 */
export function DiagnosticsPanel() {
  const { t } = useAppTranslation(shareDiagnosticsNs);
  const copy = useCopyText();
  const diagnostics = useMutation({
    mutationFn: async () => shareableDiagnostics(await api.systemDiagnostics()),
    // The panel says what went wrong in its own words.
    meta: { handlesError: true },
  });
  const refused =
    diagnostics.error instanceof ApiError && (diagnostics.error.status === 403 || diagnostics.error.status === 404);
  const text = diagnostics.data;

  return (
    <Panel icon={<Stethoscope />} title={t("title")}>
      <Text size="sm" tone="subtle">
        {t("help")}
      </Text>
      {refused ? (
        <Text tone="muted">{t("notAvailable")}</Text>
      ) : (
        <Stack gap="sm">
          {diagnostics.isError && (
            <Text size="sm" tone="danger">
              {t("loadFailed")}
            </Text>
          )}
          {text !== undefined && !diagnostics.isError && (
            <>
              <CodeBlock label={t("preview")}>{text}</CodeBlock>
              <Text size="sm" tone="muted">
                {t("review")}
              </Text>
            </>
          )}
          <Inline gap="sm">
            <Button variant="secondary" disabled={diagnostics.isPending} onClick={() => diagnostics.mutate()}>
              {text === undefined ? t("show") : t("refresh")}
            </Button>
            {text !== undefined && !diagnostics.isError && (
              <Button icon={<Copy />} onClick={() => copy(text, t("copied"))}>
                {t("copy")}
              </Button>
            )}
            <LinkChip href={reportUrl} icon={<ExternalLink />}>
              {t("report")}
            </LinkChip>
          </Inline>
        </Stack>
      )}
    </Panel>
  );
}
