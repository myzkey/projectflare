import {
  Badge,
  Button,
  DescriptionList,
  Disclosure,
  EmptyState,
  Inline,
  ItemList,
  ItemRow,
  LinkChip,
  MarkdownView,
  Panel,
  Stack,
  Text,
} from "@projectflare/ui";
import { ExternalLink, RefreshCw, Rocket } from "lucide-react";
import { type ReactNode, useState } from "react";
import { ApiError, type SystemDeployment, type SystemUpdate, type SystemUpdateOverview } from "@/shared/api";
import { useAppTranslation, useLocale } from "@/shared/i18n";
import { formatDate, notify } from "@/shared/lib";
import { useCheckSystemUpdate, useRequestSystemUpdate, useSystemUpdate } from "../api/system-update-queries";
import { manageSystemUpdateNs } from "../i18n";
import { manageSystemUpdateJa } from "../i18n/ja";

const short = (sha: string | null) => sha?.slice(0, 12) ?? "";

/** The official guide to updating, with what to back up first and how to go back. */
const updateGuideUrl =
  "https://github.com/myzkey/projectflare/blob/main/docs/updates.md#backups-rollback-and-fixing-forward";

/** Updating the installation to an official release, and the history of updates and deployments. */
export function SystemUpdatePanel() {
  const { t } = useAppTranslation(manageSystemUpdateNs);
  const { overview, error } = useSystemUpdate();
  if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
    return (
      <Panel icon={<Rocket />} title={t("title")}>
        <Text tone="muted">{t("notAvailable")}</Text>
      </Panel>
    );
  }
  return (
    <Stack gap="md">
      <Panel icon={<Rocket />} title={t("title")}>
        <Text size="sm" tone="subtle">
          {t("help")}
        </Text>
        {overview && <Versions overview={overview} />}
        {overview?.managed_by ? (
          <Text size="sm" tone="muted">
            {t("managedByProvider")}
          </Text>
        ) : (
          <>
            {overview && <Notices overview={overview} />}
            {overview && overview.check_enabled && !overview.hook_configured && <HookMissing />}
            {overview?.active ? (
              <Progress update={overview.active} />
            ) : (
              overview?.check_enabled && <Actions overview={overview} />
            )}
          </>
        )}
        {overview?.latest?.notes && <ReleaseNotes overview={overview} />}
      </Panel>
      {overview && <History updates={overview.updates} deployments={overview.deployments} />}
    </Stack>
  );
}

const errorCodes = Object.keys(manageSystemUpdateJa.errors) as Array<keyof typeof manageSystemUpdateJa.errors>;

/** The words for an error code the server or a build recorded; an unknown one as it is. */
function useErrorText() {
  const { t } = useAppTranslation(manageSystemUpdateNs);
  return (code: string | null) => {
    const known = errorCodes.find((key) => key === code);
    return known ? t(`errors.${known}`) : (code ?? "");
  };
}

/**
 * What the official release information says about the running version. Shown once a release is known and the
 * installation updates itself; "unknown" stands wherever that information is missing or was not accepted.
 */
function useStateRows(overview: SystemUpdateOverview) {
  const { t } = useAppTranslation(manageSystemUpdateNs);
  const { assessment, metadata } = overview;
  if (!overview.latest || overview.managed_by) return [];
  const floor = metadata?.support.minimum_version;
  const tested = metadata?.direct_upgrade.verified_from ?? [];
  const support =
    assessment.support === "unknown"
      ? t("unknown")
      : `${t(`supportState.${assessment.support}`)}${floor ? ` · ≥ ${floor}` : ""}`;
  const security = !assessment.security_fixes
    ? t("unknown")
    : t(assessment.security_fixes.length > 0 ? "securityState.affected" : "securityState.none");
  const direct =
    assessment.direct_upgrade === "unknown"
      ? t("unknown")
      : `${t(`directState.${assessment.direct_upgrade}`)}${tested.length > 0 ? ` · ${tested.join(", ")}` : ""}`;
  return [
    { label: t("supportLabel"), value: support },
    { label: t("securityLabel"), value: security },
    ...(overview.update_available ? [{ label: t("directLabel"), value: direct }] : []),
  ];
}

function Versions({ overview }: { overview: SystemUpdateOverview }) {
  const { t } = useAppTranslation(manageSystemUpdateNs);
  const { locale } = useLocale();
  const errorText = useErrorText();
  const stateRows = useStateRows(overview);
  const { running, latest } = overview;
  return (
    <>
      <DescriptionList
        items={[
          {
            label: t("current"),
            value: `${running.tag ?? running.version}${running.build ? ` (${running.build})` : ""}`,
          },
          {
            label: t("latest"),
            value: latest
              ? `${latest.tag}${latest.published_at ? ` · ${formatDate(latest.published_at, locale)}` : ""}`
              : overview.checked_at && !overview.check_error
                ? t("noRelease")
                : "—",
          },
          {
            label: t("lastChecked"),
            value: overview.checked_at ? formatDate(overview.checked_at, locale) : t("notChecked"),
          },
          ...stateRows,
        ]}
      />
      {overview.check_error && (
        <Text size="sm" tone="danger">
          {t("checkFailed", { message: errorText(overview.check_error) })}
        </Text>
      )}
      {overview.check_error && latest && overview.release_checked_at && (
        <Text size="sm" tone="muted">
          {t("notice.cached", { date: formatDate(overview.release_checked_at, locale) })}
        </Text>
      )}
    </>
  );
}

function Notice(props: { tone?: "danger" | "warning"; title: string; children: ReactNode }) {
  return (
    <Stack gap="xs">
      <Text weight="medium" tone={props.tone ?? "default"}>
        {props.title}
      </Text>
      {props.children}
    </Stack>
  );
}

function GuideLink() {
  const { t } = useAppTranslation(manageSystemUpdateNs);
  return <LinkChip href={updateGuideUrl}>{t("updateGuide")}</LinkChip>;
}

/** Why support, security and compatibility cannot be told, or null when they can (or no release is known). */
function unknownReason(overview: SystemUpdateOverview) {
  if (!overview.latest) return null;
  switch (overview.metadata_status) {
    case "ok":
      return overview.assessment.version === null ? "unofficial" : null;
    case "missing":
    case "unavailable":
    case "unsupported_schema":
      return overview.metadata_status;
    case "invalid":
    case "mismatch":
    case "not_stable":
      return "rejected";
    default:
      return null;
  }
}

/**
 * What an admin should know before deciding: missing security fixes first, then the end of support, then what
 * cannot be told. They inform; none of them stops the installation or the update.
 */
function Notices({ overview }: { overview: SystemUpdateOverview }) {
  const { t } = useAppTranslation(manageSystemUpdateNs);
  const { locale } = useLocale();
  const { assessment, latest, metadata } = overview;
  const fixes = assessment.security_fixes ?? [];
  const important = fixes.some((fix) => fix.severity === "critical" || fix.severity === "high");
  const reason = unknownReason(overview);
  const floor = metadata?.support.minimum_version;
  return (
    <>
      {!overview.check_enabled && (
        <Notice title={t("notice.checkOffTitle")}>
          <Text size="sm" tone="muted">
            {t("notice.checkOffBody")}
          </Text>
        </Notice>
      )}
      {latest && fixes.length > 0 && (
        <Notice
          tone={important ? "danger" : "warning"}
          title={t(important ? "notice.securityImportantTitle" : "notice.securityTitle")}
        >
          <Text size="sm" tone="muted">
            {t("notice.securityBody", { tag: latest.tag })}
          </Text>
          <Inline gap="sm">
            {fixes.map((fix) => (
              <LinkChip key={fix.id} href={fix.url}>
                {t("notice.securityFix", {
                  id: fix.id,
                  severity: t(`severity.${fix.severity}`),
                  version: fix.fixed_in,
                })}
              </LinkChip>
            ))}
          </Inline>
        </Notice>
      )}
      {assessment.support === "unsupported" && floor && (
        <Notice tone="warning" title={t("notice.unsupportedTitle")}>
          <Text size="sm" tone="muted">
            {t("notice.unsupportedBody", { version: floor })}
          </Text>
        </Notice>
      )}
      {latest && overview.update_available && assessment.direct_upgrade === "unverified" && (
        <Notice tone="warning" title={t("notice.unverifiedTitle")}>
          <Text size="sm" tone="muted">
            {t("notice.unverifiedBody", { tag: latest.tag })}
          </Text>
          <GuideLink />
        </Notice>
      )}
      {reason && (
        <Notice title={t("notice.unknownTitle")}>
          <Text size="sm" tone="muted">
            {t(`notice.unknownReason.${reason}`)}
          </Text>
          {overview.update_available && <GuideLink />}
        </Notice>
      )}
      {overview.check_stale && overview.release_checked_at && (
        <Notice tone="warning" title={t("notice.staleTitle")}>
          <Text size="sm" tone="muted">
            {t("notice.staleBody", { date: formatDate(overview.release_checked_at, locale) })}
          </Text>
        </Notice>
      )}
    </>
  );
}

function HookMissing() {
  const { t } = useAppTranslation(manageSystemUpdateNs);
  return (
    <Stack gap="xs">
      <Text weight="medium">{t("hookMissingTitle")}</Text>
      <Text size="sm" tone="muted">
        {t("hookMissing")}
      </Text>
    </Stack>
  );
}

function Actions({ overview }: { overview: SystemUpdateOverview }) {
  const { t } = useAppTranslation(manageSystemUpdateNs);
  const errorText = useErrorText();
  const check = useCheckSystemUpdate();
  const request = useRequestSystemUpdate();
  const [confirming, setConfirming] = useState(false);
  const latest = overview.latest;
  const canUpdate = Boolean(latest && overview.update_available && overview.hook_configured);
  const fail = (error: unknown) => notify.error(error instanceof ApiError ? errorText(error.code) : error);

  if (confirming && latest) {
    return (
      <Stack gap="sm">
        <Text>{t("confirm", { tag: latest.tag })}</Text>
        {overview.assessment.direct_upgrade !== "verified" && (
          <Stack gap="xs">
            <Text size="sm" tone="warning">
              {overview.assessment.direct_upgrade === "unverified"
                ? t("notice.unverifiedBody", { tag: latest.tag })
                : t("notice.unknownTitle")}
            </Text>
            <GuideLink />
          </Stack>
        )}
        <Inline gap="sm">
          <Button
            disabled={request.isPending}
            onClick={() =>
              request.mutate(latest.tag, {
                onSuccess: () => notify.success(t("requested", { tag: latest.tag })),
                onError: fail,
                onSettled: () => setConfirming(false),
              })
            }
          >
            {t("confirmUpdate")}
          </Button>
          <Button variant="secondary" onClick={() => setConfirming(false)}>
            {t("cancel")}
          </Button>
        </Inline>
      </Stack>
    );
  }
  return (
    <Stack gap="sm">
      {overview.checked_at && !overview.check_error && (
        <Text size="sm">
          {latest && overview.update_available ? t("available", { tag: latest.tag }) : latest ? t("upToDate") : null}
        </Text>
      )}
      <Inline gap="sm">
        <Button
          variant="secondary"
          icon={<RefreshCw />}
          disabled={check.isPending}
          onClick={() => check.mutate(undefined, { onError: fail })}
        >
          {check.isPending ? t("checking") : t("check")}
        </Button>
        {canUpdate && (
          <Button icon={<Rocket />} onClick={() => setConfirming(true)}>
            {t("updateNow")}
          </Button>
        )}
      </Inline>
    </Stack>
  );
}

function Progress({ update }: { update: SystemUpdate }) {
  const { t } = useAppTranslation(manageSystemUpdateNs);
  const { locale } = useLocale();
  return (
    <Stack gap="xs">
      <Inline gap="sm">
        <Text weight="medium">{t("progressTitle", { tag: update.tag })}</Text>
        <Badge tone="brand">{t(`status.${update.status}`)}</Badge>
      </Inline>
      <Text size="sm" tone="muted">
        {t("requestedAt", { date: formatDate(update.requested_at, locale) })}
      </Text>
      <Text size="sm" tone="subtle">
        {t("progressHelp")}
      </Text>
    </Stack>
  );
}

function ReleaseNotes({ overview }: { overview: SystemUpdateOverview }) {
  const { t } = useAppTranslation(manageSystemUpdateNs);
  const latest = overview.latest;
  if (!latest?.notes) return null;
  return (
    <Disclosure summary={`${t("releaseNotes")} · ${latest.tag}`}>
      <Stack gap="sm">
        <MarkdownView markdown={latest.notes} size="sm" />
        {latest.url && (
          <LinkChip href={latest.url} icon={<ExternalLink />}>
            {t("openRelease")}
          </LinkChip>
        )}
      </Stack>
    </Disclosure>
  );
}

const statusTone = { requested: "brand", building: "brand", deployed: "success", failed: "danger" } as const;

function History({ updates, deployments }: { updates: SystemUpdate[]; deployments: SystemDeployment[] }) {
  const { t } = useAppTranslation(manageSystemUpdateNs);
  const { locale } = useLocale();
  const errorText = useErrorText();
  return (
    <>
      <Panel title={t("history")}>
        {updates.length === 0 ? (
          <EmptyState>{t("noHistory")}</EmptyState>
        ) : (
          <ItemList label={t("history")}>
            {updates.map((update) => (
              <ItemRow
                key={update.id}
                title={update.tag}
                badges={<Badge tone={statusTone[update.status]}>{t(`status.${update.status}`)}</Badge>}
                description={[
                  t("requestedAt", { date: formatDate(update.requested_at, locale) }),
                  update.finished_at ? t("finishedAt", { date: formatDate(update.finished_at, locale) }) : null,
                  update.error ? errorText(update.error) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              />
            ))}
          </ItemList>
        )}
      </Panel>
      <Panel title={t("deployments")}>
        {deployments.length === 0 ? (
          <EmptyState>{t("noDeployments")}</EmptyState>
        ) : (
          <ItemList label={t("deployments")}>
            {deployments.map((deployment) => (
              <ItemRow
                key={deployment.id}
                title={deployment.tag ?? t("fromRepository")}
                badges={<Badge>{deployment.source === "update" ? t("sourceUpdate") : t("sourcePush")}</Badge>}
                description={`${short(deployment.commit_sha)} · ${formatDate(deployment.deployed_at, locale)}`}
              />
            ))}
          </ItemList>
        )}
      </Panel>
    </>
  );
}
