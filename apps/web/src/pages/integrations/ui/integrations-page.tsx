import {
  Button,
  EmptyState,
  Field,
  Form,
  IconButton,
  Input,
  ItemList,
  ItemRow,
  ListSkeleton,
  Panel,
  SegmentedControl,
  SegmentedItem,
  Select,
  Text,
  TextButton,
} from "@projectflare/ui";
import { Bell, GitPullRequest, History, KeyRound, RadioTower, Trash2 } from "lucide-react";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { type FormEvent, useState } from "react";
import {
  useCreateNotificationChannel,
  useCreateWebhookEndpoint,
  useDeleteNotificationChannel,
  useDeleteRepository,
  useDeleteWebhookEndpoint,
  useGitHubEvents,
  useGitHubRepositories,
  useGitHubWebhook,
  useLinkRepository,
  useNotificationChannels,
  useRotateGitHubWebhookSecret,
  useWebhookEndpoints,
} from "@/entities/integration";
import { useLocalizeNotification, useNotifications } from "@/entities/notification";
import { usePermissions, useSession } from "@/entities/project";
import { priorities, taskNs } from "@/entities/task";
import { AutomationsPanel } from "@/features/manage-automations";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { formatDate, notify } from "@/shared/lib";
import { integrationsNs } from "../i18n";

const sections = ["github", "webhooks", "notifications", "automations"] as const;

/** Submits a form's fields; the form is cleared once saved. */
function submit(mutate: (body: Record<string, unknown>, options: { onSuccess(): void }) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    mutate(Object.fromEntries(new FormData(form).entries()), { onSuccess: () => form.reset() });
  };
}

/**
 * GitHub repositories, generic webhooks, notification channels and automation rules of a project,
 * as tabs (?section=).
 */
export function IntegrationsPage({ projectId }: { projectId: string }) {
  const { t, locale } = useAppTranslation(integrationsNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { workspace } = useSession();
  const [section, setSection] = useQueryState("section", parseAsStringLiteral(sections).withDefault("github"));
  const linkedRepositories = useGitHubRepositories(workspace?.id ?? null);
  const repositories = linkedRepositories.items.filter((repo) => repo.project_id === projectId);
  const { items: events, loading: eventsLoading } = useGitHubEvents(projectId);
  const { items: endpoints, loading: endpointsLoading } = useWebhookEndpoints(projectId);
  const { items: channels, loading: channelsLoading } = useNotificationChannels(projectId);
  const { notifications, hasMore, loadMore, isPending: historyLoading } = useNotifications(projectId);
  // What is still on its way: rows in the shape of the list, never "none yet" before it has come.
  const loadingRows = <ListSkeleton label={commonT("loadingContent")} rows={2} rowHeight="lg" framed={false} />;
  const localize = useLocalizeNotification();
  const { isWorkspaceAdmin } = usePermissions(projectId);
  const linkRepository = useLinkRepository(workspace?.id ?? null);
  const deleteRepository = useDeleteRepository(workspace?.id ?? null);
  const createEndpoint = useCreateWebhookEndpoint(projectId);
  const createChannel = useCreateNotificationChannel(projectId);
  const deleteEndpoint = useDeleteWebhookEndpoint(projectId);
  const deleteChannel = useDeleteNotificationChannel(projectId);
  const labels = {
    github: "GitHub",
    webhooks: t("webhooks"),
    notifications: t("notifications"),
    automations: t("automations"),
  };

  return (
    <>
      <SegmentedControl label={t("sections")}>
        {sections.map((value) => (
          <SegmentedItem key={value} active={section === value} onClick={() => setSection(value)}>
            {labels[value]}
          </SegmentedItem>
        ))}
      </SegmentedControl>

      {section === "github" && (
        <>
          <Panel
            icon={<GitPullRequest />}
            title={t("repositories")}
            meta={linkedRepositories.loading ? undefined : String(repositories.length)}
          >
            <Form
              layout="row"
              align="end"
              aria-label={t("linkRepository")}
              onSubmit={submit((body, options) => linkRepository.mutate({ ...body, project_id: projectId }, options))}
            >
              <Field label={t("owner")}>
                <Input name="owner" required />
              </Field>
              <Field label={t("repo")}>
                <Input name="name" required />
              </Field>
              <Field label={t("repositoryUrl")}>
                <Input name="repositoryUrl" type="url" placeholder="https://github.com/…" required />
              </Field>
              <Button type="submit" icon={<GitPullRequest />}>
                {t("linkRepository")}
              </Button>
            </Form>
            {linkedRepositories.loading ? (
              loadingRows
            ) : repositories.length ? (
              <ItemList label={t("repositories")}>
                {repositories.map((repo) => (
                  <ItemRow
                    key={repo.id}
                    title={`${repo.owner}/${repo.name}`}
                    description={repo.repository_url}
                    actions={
                      // Releasing is the organization's (its admins'): another organization may then link it.
                      isWorkspaceAdmin && (
                        <IconButton
                          size="sm"
                          variant="danger"
                          label={t("deleteRepository")}
                          icon={<Trash2 />}
                          disabled={deleteRepository.isPending}
                          onClick={() => {
                            if (window.confirm(t("deleteRepositoryConfirm", { name: `${repo.owner}/${repo.name}` })))
                              deleteRepository.mutate(repo.id);
                          }}
                        />
                      )
                    }
                  />
                ))}
              </ItemList>
            ) : (
              <EmptyState icon={<GitPullRequest />}>{t("emptyRepositories")}</EmptyState>
            )}
          </Panel>
          {isWorkspaceAdmin && <OrganizationWebhookPanel workspaceId={workspace?.id ?? null} />}
          <Panel
            icon={<History />}
            title={t("events")}
            meta={eventsLoading ? undefined : t("eventCount", { count: events.length })}
          >
            {eventsLoading ? (
              loadingRows
            ) : events.length ? (
              <ItemList label={t("events")}>
                {events.map((event) => (
                  <ItemRow
                    key={event.id}
                    title={event.event_type}
                    description={`${event.status} · ${formatDate(event.created_at, locale)}`}
                  />
                ))}
              </ItemList>
            ) : (
              <EmptyState>{t("emptyEvents")}</EmptyState>
            )}
          </Panel>
        </>
      )}

      {section === "webhooks" && (
        <Panel
          icon={<RadioTower />}
          title={t("endpoints")}
          meta={endpointsLoading ? undefined : t("endpointCount", { count: endpoints.length })}
        >
          <Form
            layout="row"
            align="end"
            aria-label={t("createEndpoint")}
            onSubmit={submit((body, options) =>
              createEndpoint.mutate(body, {
                onSuccess: (endpoint) => {
                  options.onSuccess();
                  notify.success(
                    t("newToken", {
                      token: endpoint.token ?? t("hidden"),
                      endpoint: endpoint.endpoint_url ?? `/api/webhooks/generic/${endpoint.id}`,
                    }),
                  );
                },
              }),
            )}
          >
            <Field label={t("endpointName")}>
              <Input name="name" required />
            </Field>
            <Field label={t("source")}>
              <Input name="source" />
            </Field>
            <Field label={taskT("field.priority")}>
              <Select name="defaultPriority" defaultValue="medium">
                {priorities.map((priority) => (
                  <option key={priority} value={priority}>
                    {taskT(`priority.${priority}`)}
                  </option>
                ))}
              </Select>
            </Field>
            <Button type="submit" icon={<RadioTower />}>
              {t("createEndpoint")}
            </Button>
          </Form>
          {endpointsLoading ? (
            loadingRows
          ) : endpoints.length ? (
            <>
              <Text size="xs" tone="subtle">
                {t("idempotencyHint")}
              </Text>
              <ItemList label={t("endpoints")}>
                {endpoints.map((endpoint) => (
                  <ItemRow
                    key={endpoint.id}
                    title={endpoint.name}
                    actions={
                      <IconButton
                        size="sm"
                        variant="danger"
                        label={t("deleteEndpoint")}
                        icon={<Trash2 />}
                        disabled={deleteEndpoint.isPending}
                        onClick={() => {
                          if (window.confirm(t("deleteEndpointConfirm", { name: endpoint.name })))
                            deleteEndpoint.mutate(endpoint.id);
                        }}
                      />
                    }
                    description={
                      <Text size="xs" tone="subtle" mono={true} breakAnywhere={true}>
                        {`${location.origin}/api/webhooks/generic/${endpoint.id}`}
                      </Text>
                    }
                  />
                ))}
              </ItemList>
            </>
          ) : (
            <EmptyState icon={<RadioTower />}>{t("emptyEndpoints")}</EmptyState>
          )}
        </Panel>
      )}

      {section === "notifications" && (
        <>
          <Panel icon={<Bell />} title={t("channels")} meta={channelsLoading ? undefined : String(channels.length)}>
            <Form
              layout="row"
              align="end"
              aria-label={t("addChannel")}
              onSubmit={submit((body, options) => createChannel.mutate(body, options))}
            >
              <Field label={t("channelName")}>
                <Input name="name" required />
              </Field>
              <Field label={t("channelType")}>
                <Select name="channel_type" defaultValue="slack">
                  <option value="slack">Slack</option>
                  <option value="webhook">Webhook</option>
                  <option value="lark">Lark</option>
                </Select>
              </Field>
              <Field label={t("targetUrl")}>
                <Input name="target_url" type="url" placeholder={t("slackWebhookUrl")} required />
              </Field>
              <Button type="submit" icon={<Bell />}>
                {t("addChannel")}
              </Button>
            </Form>
            {channelsLoading ? (
              loadingRows
            ) : channels.length ? (
              <ItemList label={t("channels")}>
                {channels.map((channel) => (
                  <ItemRow
                    key={channel.id}
                    title={channel.name}
                    actions={
                      <IconButton
                        size="sm"
                        variant="danger"
                        label={t("deleteChannel")}
                        icon={<Trash2 />}
                        disabled={deleteChannel.isPending}
                        onClick={() => {
                          if (window.confirm(t("deleteChannelConfirm", { name: channel.name })))
                            deleteChannel.mutate(channel.id);
                        }}
                      />
                    }
                    description={`${channel.channel_type} · ${channel.target_url}`}
                  />
                ))}
              </ItemList>
            ) : (
              <EmptyState icon={<Bell />}>{t("emptyChannels")}</EmptyState>
            )}
          </Panel>
          <Panel icon={<History />} title={t("history")}>
            {historyLoading ? (
              loadingRows
            ) : notifications.length ? (
              <>
                <ItemList label={t("history")}>
                  {notifications.map((notification) => {
                    const text = localize(notification);
                    return (
                      <ItemRow
                        key={notification.id}
                        title={text.title}
                        description={
                          <>
                            <span>{`${notification.source} · ${formatDate(notification.created_at, locale)}`}</span>
                            {text.body && <Text size="sm">{text.body}</Text>}
                          </>
                        }
                      />
                    );
                  })}
                </ItemList>
                {hasMore && <TextButton onClick={loadMore}>{commonT("loadMore")}</TextButton>}
              </>
            ) : (
              <EmptyState>{t("emptyHistory")}</EmptyState>
            )}
          </Panel>
        </>
      )}

      {section === "automations" && <AutomationsPanel projectId={projectId} />}
    </>
  );
}

/**
 * The organization's own GitHub webhook URL and secret: deliveries to it reach only the organization's repositories.
 * The secret is shown once, when it is made; making another one replaces it at once.
 */
function OrganizationWebhookPanel({ workspaceId }: { workspaceId: string | null }) {
  const { t, locale } = useAppTranslation(integrationsNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const webhook = useGitHubWebhook(workspaceId, true);
  const rotate = useRotateGitHubWebhookSecret(workspaceId);
  const [secret, setSecret] = useState<string | null>(null);
  const configured = webhook.data?.configured ?? false;
  const url = webhook.data?.url ?? (webhook.data?.path ? `${location.origin}${webhook.data.path}` : null);

  return (
    <Panel icon={<KeyRound />} title={t("organizationWebhook")}>
      <Text size="xs" tone="subtle">
        {t("organizationWebhookHelp")}
      </Text>
      {webhook.isLoading ? (
        <ListSkeleton label={commonT("loadingContent")} rows={1} rowHeight="lg" framed={false} />
      ) : configured && url ? (
        <ItemList label={t("organizationWebhook")}>
          <ItemRow
            title={t("payloadUrl")}
            description={
              <Text size="xs" tone="subtle" mono={true} breakAnywhere={true}>
                {url}
              </Text>
            }
          />
          <ItemRow
            title={t("webhookSecret")}
            description={
              secret ? (
                <>
                  <Text size="xs" tone="subtle" mono={true} breakAnywhere={true}>
                    {secret}
                  </Text>
                  <Text size="xs">{t("webhookSecretOnce")}</Text>
                </>
              ) : (
                t("webhookSecretCreated", { date: formatDate(webhook.data?.created_at ?? "", locale) })
              )
            }
          />
        </ItemList>
      ) : (
        <EmptyState icon={<KeyRound />}>{t("emptyOrganizationWebhook")}</EmptyState>
      )}
      <div>
        <Button
          type="button"
          icon={<KeyRound />}
          disabled={rotate.isPending || webhook.isLoading}
          onClick={() => {
            if (configured && !window.confirm(t("rotateWebhookSecretConfirm"))) return;
            rotate.mutate(undefined, { onSuccess: (created) => setSecret(created.secret ?? null) });
          }}
        >
          {configured ? t("rotateWebhookSecret") : t("createWebhookSecret")}
        </Button>
      </div>
    </Panel>
  );
}
