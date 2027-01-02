import {
  Badge,
  Button,
  CodeBlock,
  Disclosure,
  EmptyState,
  Feed,
  FeedGroup,
  FeedItem,
  Field,
  IconButton,
  Inline,
  ItemList,
  ItemRow,
  ListSkeleton,
  MarkdownView,
  PageColumn,
  Panel,
  Select,
  Stack,
  Switch,
  Text,
  TextButton,
} from "@projectflare/ui";
import { Bot, KeyRound, RotateCcw } from "lucide-react";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { type ComponentProps, useState } from "react";
import {
  type AiSessionDisplayState,
  aiSessionDisplayState,
  useAiActivities,
  useAiActivitySettings,
  useAiSessions,
  useDeleteAiActivity,
  useUpdateAiActivitySettings,
} from "@/entities/ai-activity";
import { useProjectMembers } from "@/entities/member";
import { usePermissions, useSession } from "@/entities/project";
import { type AiActivity, type AiSession, type AiSessionQuery, ApiError } from "@/shared/api";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { formatShortDate, formatTime, groupByDay, notify } from "@/shared/lib";
import { navigate } from "@/shared/routing";
import { aiActivityNs } from "../i18n";
import { ActivityTaskLinks } from "./activity-task-links";

const periods = ["all", "24h", "7d", "30d"] as const;
const periodMs: Record<(typeof periods)[number], number | null> = {
  all: null,
  "24h": 24 * 3_600_000,
  "7d": 7 * 86_400_000,
  "30d": 30 * 86_400_000,
};
/** Where a period starts, from now; none for all of it. */
function startOf(period: (typeof periods)[number]) {
  const span = periodMs[period];
  return span === null ? undefined : new Date(Date.now() - span).toISOString();
}
const periodLabelKey = { all: "periodAll", "24h": "period24h", "7d": "period7d", "30d": "period30d" } as const;
const states = ["all", "active", "idle", "ended"] as const;
/** The tools offered in the filter; any other a session names is offered too. */
const knownTools = ["claude_code"];

const toolLabel = (tool: string) =>
  tool === "claude_code" ? "Claude Code" : tool.replace(/_/g, " ").replace(/^./, (first) => first.toUpperCase());

const stateTone: Record<AiSessionDisplayState, ComponentProps<typeof FeedItem>["tone"]> = {
  active: "info",
  idle: "brand",
  ended: "success",
  unknown: "warning",
};

/**
 * What members' AI tools did in a project (AI Activity, docs/ai-activity.md), apart from its tasks: sharing, how to
 * set it up, and the sessions, filtered (?period=, ?member=, ?tool=, ?state=), each opening to its activities.
 * Read again every minute while shown, or with Refresh.
 */
export function AiActivityPage({ projectId }: { projectId: string }) {
  const { t } = useAppTranslation(aiActivityNs);
  const { settings, error: settingsError } = useAiActivitySettings(projectId);
  if (settingsError instanceof ApiError && (settingsError.status === 403 || settingsError.status === 404)) {
    return (
      <PageColumn width="wide">
        <EmptyState title={t("title")} icon={<Bot />}>
          {t("forbidden")}
        </EmptyState>
      </PageColumn>
    );
  }
  return (
    <PageColumn width="wide">
      <SharingPanel projectId={projectId} enabled={settings?.enabled ?? null} />
      <Sessions projectId={projectId} sharing={settings?.enabled ?? null} />
    </PageColumn>
  );
}

function SharingPanel({ projectId, enabled }: { projectId: string; enabled: boolean | null }) {
  const { t } = useAppTranslation(aiActivityNs);
  const { canManage } = usePermissions(projectId);
  const update = useUpdateAiActivitySettings(projectId);
  return (
    <Panel
      icon={<Bot />}
      title={t("title")}
      actions={
        enabled !== null &&
        canManage && (
          <Switch
            label={t("sharingSwitch")}
            checked={enabled}
            disabled={update.isPending}
            onChange={(next) =>
              update.mutate(next, {
                onSuccess: () => notify.success(next ? t("sharingOnMessage") : t("sharingOffMessage")),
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
        {enabled !== null && (
          <Text size="sm">
            {enabled ? t("sharingOn") : t("sharingOff")}
            {!canManage && ` ${t("sharingAdminsOnly")}`}
          </Text>
        )}
        <Disclosure summary={t("setup")} defaultOpen={enabled === false && canManage}>
          <Text size="sm">{t("setupToken")}</Text>
          <div>
            <Button
              variant="secondary"
              size="sm"
              icon={<KeyRound />}
              onClick={() => navigate({ view: "account", projectId: null, taskId: null })}
            >
              {t("openTokens")}
            </Button>
          </div>
          <Text size="sm">{t("setupCli")}</Text>
          <CodeBlock label={t("setup")}>
            {[
              `projectflare activity setup --url ${window.location.origin} --project ${projectId}`,
              "projectflare activity hooks",
              "projectflare activity on",
            ].join("\n")}
          </CodeBlock>
          <Text size="sm" tone="subtle">
            {t("setupPrivacy")}
          </Text>
        </Disclosure>
        <Disclosure summary={t("deletion")}>
          <Text size="sm" tone="subtle">
            {t("deletionHelp")}
          </Text>
          <Inline gap="sm" wrap={true}>
            <DeleteButton projectId={projectId} target="mine" />
            {canManage && <DeleteButton projectId={projectId} target="all" />}
          </Inline>
        </Disclosure>
      </Stack>
    </Panel>
  );
}

/**
 * Deletes AI Activity after asking: one session, one's own, or everyone's. Turning sharing off deletes nothing: this
 * is the one way to remove what was shared before the 90 days are up.
 */
function DeleteButton({ projectId, target }: { projectId: string; target: { sessionId: string } | "mine" | "all" }) {
  const { t } = useAppTranslation(aiActivityNs);
  const remove = useDeleteAiActivity(projectId);
  const [label, confirm] =
    target === "mine"
      ? [t("deleteMine"), t("deleteMineConfirm")]
      : target === "all"
        ? [t("deleteAll"), t("deleteAllConfirm")]
        : [t("deleteSession"), t("deleteSessionConfirm")];
  return (
    <Button
      size="sm"
      variant={target === "all" ? "danger" : "secondary"}
      disabled={remove.isPending}
      onClick={() => {
        if (!window.confirm(confirm)) return;
        // A session's own button leaves the page with it, once the list is read again, and the callbacks of mutate()
        // do not run after that: the promise still answers. A failure is told by the query client.
        remove.mutateAsync(target).then(
          (result) => notify.success(t("deleted", { count: result.deleted })),
          () => undefined,
        );
      }}
    >
      {label}
    </Button>
  );
}

function Sessions({ projectId, sharing }: { projectId: string; sharing: boolean | null }) {
  const { t, locale } = useAppTranslation(aiActivityNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { members } = useProjectMembers(projectId);
  const { me } = useSession();
  const { canManage } = usePermissions(projectId);
  const [period, setPeriod] = useQueryState("period", parseAsStringLiteral(periods).withDefault("all"));
  const [member, setMember] = useQueryState("member");
  const [tool, setTool] = useQueryState("tool");
  const [state, setState] = useQueryState("state", parseAsStringLiteral(states).withDefault("all"));
  // The start of the period is fixed when it is chosen, so each read asks for the same sessions.
  const [periodStart, setPeriodStart] = useState(() => startOf(period));
  const filter: AiSessionQuery = {
    ...(periodStart ? { from: periodStart } : {}),
    ...(member ? { userId: member } : {}),
    ...(tool ? { tool } : {}),
    ...(state !== "all" ? { state } : {}),
  };
  const { sessions, hasMore, loadMore, isPending, isFetching, error, updatedAt, refresh } = useAiSessions(
    projectId,
    filter,
  );
  const filtered = Boolean(periodStart || member || tool || state !== "all");
  const tools = [...new Set([...knownTools, ...sessions.map((session) => session.tool), ...(tool ? [tool] : [])])];
  const name = (userId: string) => members.find((person) => person.user_id === userId)?.name ?? t("formerMember");

  return (
    <Panel
      title={t("sessions")}
      meta={updatedAt ? t("updated", { time: formatTime(new Date(updatedAt).toISOString(), locale) }) : undefined}
      actions={
        <IconButton label={t("refresh")} icon={<RotateCcw />} size="sm" disabled={isFetching} onClick={refresh} />
      }
    >
      <Stack gap="md">
        <Inline gap="sm" wrap={true}>
          <Field label={t("period")}>
            <Select
              value={period}
              onChange={(event) => {
                const next = event.currentTarget.value as typeof period;
                void setPeriod(next);
                setPeriodStart(startOf(next));
              }}
            >
              {periods.map((value) => (
                <option key={value} value={value}>
                  {t(periodLabelKey[value])}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("member")}>
            <Select value={member ?? ""} onChange={(event) => void setMember(event.currentTarget.value || null)}>
              <option value="">{t("memberAll")}</option>
              {members.map((person) => (
                <option key={person.user_id} value={person.user_id}>
                  {person.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("tool")}>
            <Select value={tool ?? ""} onChange={(event) => void setTool(event.currentTarget.value || null)}>
              <option value="">{t("toolAll")}</option>
              {tools.map((value) => (
                <option key={value} value={value}>
                  {toolLabel(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("state")}>
            <Select value={state} onChange={(event) => void setState(event.currentTarget.value as typeof state)}>
              <option value="all">{t("stateAll")}</option>
              <option value="active">{t("stateActive")}</option>
              <option value="idle">{t("stateIdle")}</option>
              <option value="ended">{t("stateEnded")}</option>
            </Select>
          </Field>
        </Inline>
        {isPending ? (
          <ListSkeleton label={commonT("loadingContent")} rows={3} rowHeight="lg" framed={false} />
        ) : error ? (
          <EmptyState
            action={
              <Button variant="secondary" size="sm" onClick={refresh}>
                {t("retry")}
              </Button>
            }
          >
            {error instanceof ApiError && (error.status === 403 || error.status === 404)
              ? t("forbidden")
              : t("loadFailed")}
          </EmptyState>
        ) : !sessions.length ? (
          <EmptyState>{filtered ? t("emptyFiltered") : sharing === false ? t("emptyOff") : t("empty")}</EmptyState>
        ) : (
          <Feed label={t("sessions")}>
            {groupByDay(
              sessions.map((session) => ({ ...session, created_at: session.started_at })),
              { today: commonT("today"), yesterday: commonT("yesterday") },
              locale,
            ).map((group) => (
              <FeedGroup key={group.key} label={group.label}>
                {group.items.map((session) => (
                  <SessionItem
                    key={session.id}
                    projectId={projectId}
                    session={session}
                    actor={name(session.actor_user_id)}
                    now={updatedAt}
                    deletable={canManage || session.actor_user_id === me?.id}
                  />
                ))}
              </FeedGroup>
            ))}
            {hasMore && <TextButton onClick={loadMore}>{commonT("loadMore")}</TextButton>}
          </Feed>
        )}
      </Stack>
    </Panel>
  );
}

const stateLabelKey = {
  active: "stateActive",
  idle: "stateIdle",
  ended: "stateEnded",
  unknown: "stateUnknown",
} as const;

/** `now` is when the list was read: the states are judged at that time, and move on with each read. */
function SessionItem(props: {
  projectId: string;
  session: AiSession;
  actor: string;
  now: number;
  /** One's own session, or any for the project's admins. */
  deletable: boolean;
}) {
  const { t, locale } = useAppTranslation(aiActivityNs);
  const { session } = props;
  const [open, setOpen] = useState(false);
  const shown = aiSessionDisplayState(session, props.now);
  const time = (value: string) => formatTime(value, locale);
  const until = session.ended_at ?? session.last_seen_at;
  return (
    <FeedItem
      icon={<Bot />}
      tone={stateTone[shown]}
      title={session.title ?? toolLabel(session.tool)}
      meta={`${time(session.started_at)} – ${time(until)}`}
      details={
        <>
          <Inline gap="sm" wrap={true}>
            <Badge tone={shown === "unknown" ? "danger" : shown === "ended" ? "success" : "neutral"}>
              {t(stateLabelKey[shown])}
            </Badge>
            <Text size="sm" tone="subtle">
              {[props.actor, toolLabel(session.tool), t("lastReport", { time: time(session.last_seen_at) })].join(
                " · ",
              )}
            </Text>
          </Inline>
          {shown === "unknown" && (
            <Text size="sm" tone="subtle">
              {t("unknownHelp")}
            </Text>
          )}
          <Inline gap="sm" wrap={true}>
            <TextButton onClick={() => setOpen((value) => !value)}>
              {open ? t("hideActivities") : t("showActivities")}
            </TextButton>
            {props.deletable && <DeleteButton projectId={props.projectId} target={{ sessionId: session.id }} />}
          </Inline>
          {open && <SessionActivities projectId={props.projectId} sessionId={session.id} />}
        </>
      }
    />
  );
}

const kindLabelKey = {
  implementation: "kindImplementation",
  investigation: "kindInvestigation",
  review: "kindReview",
  testing: "kindTesting",
  documentation: "kindDocumentation",
  other: "kindOther",
} as const;

function SessionActivities({ projectId, sessionId }: { projectId: string; sessionId: string }) {
  const { t } = useAppTranslation(aiActivityNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { activities, hasMore, loadMore, isPending, isError } = useAiActivities(projectId, sessionId, true);
  if (isPending) return <ListSkeleton label={commonT("loadingContent")} rows={2} framed={false} />;
  if (isError) return <Text size="sm">{t("loadFailed")}</Text>;
  if (!activities.length) return <EmptyState>{t("noActivities")}</EmptyState>;
  return (
    <Stack gap="sm">
      <ItemList label={t("activities")}>
        {activities.map((activity) => (
          <ActivityEntry key={activity.id} projectId={projectId} activity={activity} />
        ))}
      </ItemList>
      {hasMore && <TextButton onClick={loadMore}>{commonT("loadMore")}</TextButton>}
    </Stack>
  );
}

function ActivityEntry({ projectId, activity }: { projectId: string; activity: AiActivity }) {
  const { t, locale } = useAppTranslation(aiActivityNs);
  const day = formatShortDate(activity.started_at, locale);
  return (
    <ItemRow
      title={activity.title}
      badges={<Badge>{t(kindLabelKey[activity.kind] ?? "kindOther")}</Badge>}
      description={
        <Stack gap="xs">
          <Text size="sm" tone="subtle">
            {`${day} ${formatTime(activity.started_at, locale)} – ${formatTime(activity.ended_at, locale)}`}
          </Text>
          {/* Markdown without its HTML: what a client wrote is shown, never run. */}
          <MarkdownView markdown={activity.summary} />
          {activity.outcome && (
            <>
              <Text size="sm" tone="subtle">
                {t("outcome")}
              </Text>
              <MarkdownView markdown={activity.outcome} />
            </>
          )}
          <ActivityTaskLinks projectId={projectId} activity={activity} />
        </Stack>
      }
    />
  );
}
