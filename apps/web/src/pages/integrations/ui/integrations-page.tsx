import {
  Button,
  EmptyState,
  Form,
  Input,
  ListItem,
  Panel,
  Select,
  Stack,
  TabBar,
  TabItem,
  Text,
  TextButton,
} from "@projectflare/ui";
import { Bell, GitPullRequest, History, RadioTower } from "lucide-react";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import type { FormEvent } from "react";
import {
  useCreateNotificationChannel,
  useCreateWebhookEndpoint,
  useGitHubEvents,
  useGitHubRepositories,
  useLinkRepository,
  useNotificationChannels,
  useWebhookEndpoints,
} from "@/entities/integration";
import { useLocalizeNotification, useNotifications } from "@/entities/notification";
import { useSession } from "@/entities/project";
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
export function IntegrationsPage({ projectId }: { projectId: string | null }) {
  const { t, locale } = useAppTranslation(integrationsNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { workspace } = useSession();
  const [section, setSection] = useQueryState("section", parseAsStringLiteral(sections).withDefault("github"));
  const repositories = useGitHubRepositories(workspace?.id ?? null).filter((repo) => repo.project_id === projectId);
  const events = useGitHubEvents(projectId);
  const endpoints = useWebhookEndpoints(projectId);
  const channels = useNotificationChannels(projectId);
  const { notifications, hasMore, loadMore } = useNotifications(projectId);
  const localize = useLocalizeNotification();
  const linkRepository = useLinkRepository(workspace?.id ?? null);
  const createEndpoint = useCreateWebhookEndpoint(projectId);
  const createChannel = useCreateNotificationChannel(projectId);
  const labels = {
    github: "GitHub",
    webhooks: t("webhooks"),
    notifications: t("notifications"),
    automations: t("automations"),
  };

  return (
    <Stack gap="md">
      <TabBar>
        {sections.map((value) => (
          <TabItem key={value} active={section === value} onClick={() => setSection(value)}>
            {labels[value]}
          </TabItem>
        ))}
      </TabBar>

      {section === "github" && (
        <>
          <Panel icon={<GitPullRequest />} title={t("repositories")} meta={String(repositories.length)}>
            <Form
              layout="row"
              onSubmit={submit((body, options) => linkRepository.mutate({ ...body, project_id: projectId }, options))}
            >
              <Input name="owner" placeholder={t("owner")} aria-label={t("owner")} required />
              <Input name="name" placeholder={t("repo")} aria-label={t("repo")} required />
              <Input name="repositoryUrl" placeholder={t("repositoryUrl")} aria-label={t("repositoryUrl")} required />
              <Button type="submit" icon={<GitPullRequest />}>
                {t("linkRepository")}
              </Button>
            </Form>
            {repositories.length ? (
              <Stack gap="sm">
                {repositories.map((repo) => (
                  <ListItem key={repo.id} title={`${repo.owner}/${repo.name}`} meta={repo.repository_url} />
                ))}
              </Stack>
            ) : (
              <EmptyState>{t("emptyRepositories")}</EmptyState>
            )}
          </Panel>
          <Panel icon={<History />} title={t("events")} meta={t("eventCount", { count: events.length })}>
            {events.length ? (
              <Stack gap="sm">
                {events.map((event) => (
                  <ListItem
                    key={event.id}
                    title={event.event_type}
                    meta={`${event.status} / ${formatDate(event.created_at, locale)}`}
                  />
                ))}
              </Stack>
            ) : (
              <EmptyState>{t("emptyEvents")}</EmptyState>
            )}
          </Panel>
        </>
      )}

      {section === "webhooks" && (
        <Panel icon={<RadioTower />} title={t("endpoints")} meta={t("endpointCount", { count: endpoints.length })}>
          <Form
            layout="row"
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
            <Input name="name" placeholder={t("endpointName")} aria-label={t("endpointName")} required />
            <Input name="source" placeholder={t("source")} aria-label={t("source")} />
            <Select name="defaultPriority" defaultValue="medium" aria-label={taskT("field.priority")}>
              {priorities.map((priority) => (
                <option key={priority} value={priority}>
                  {taskT(`priority.${priority}`)}
                </option>
              ))}
            </Select>
            <Button type="submit" icon={<RadioTower />}>
              {t("createEndpoint")}
            </Button>
          </Form>
          {endpoints.length ? (
            <Stack gap="sm">
              {endpoints.map((endpoint) => (
                <ListItem
                  key={endpoint.id}
                  title={endpoint.name}
                  meta={
                    <Text size="xs" tone="muted" mono={true}>
                      {`${location.origin}/api/webhooks/generic/${endpoint.id}`}
                    </Text>
                  }
                />
              ))}
            </Stack>
          ) : (
            <EmptyState>{t("emptyEndpoints")}</EmptyState>
          )}
        </Panel>
      )}

      {section === "notifications" && (
        <>
          <Panel icon={<Bell />} title={t("channels")} meta={String(channels.length)}>
            <Form layout="row" onSubmit={submit((body, options) => createChannel.mutate(body, options))}>
              <Input name="name" placeholder={t("channelName")} aria-label={t("channelName")} required />
              <Select name="channel_type" defaultValue="slack" aria-label={t("channelName")}>
                <option value="slack">slack</option>
                <option value="webhook">webhook</option>
                <option value="lark">lark</option>
              </Select>
              <Input name="target_url" placeholder={t("slackWebhookUrl")} aria-label={t("targetUrl")} required />
              <Button type="submit" icon={<Bell />}>
                {t("addChannel")}
              </Button>
            </Form>
            {channels.length ? (
              <Stack gap="sm">
                {channels.map((channel) => (
                  <ListItem
                    key={channel.id}
                    title={channel.name}
                    meta={`${channel.channel_type} / ${channel.target_url}`}
                  />
                ))}
              </Stack>
            ) : (
              <EmptyState>{t("emptyChannels")}</EmptyState>
            )}
          </Panel>
          <Panel
            icon={<History />}
            title={t("history")}
            meta={t("unreadCount", { count: notifications.filter((item) => !item.read_at).length })}
          >
            {notifications.length ? (
              <Stack gap="sm">
                {notifications.map((notification) => {
                  const text = localize(notification);
                  return (
                    <ListItem
                      key={notification.id}
                      title={text.title}
                      meta={`${notification.source} / ${formatDate(notification.created_at, locale)}`}
                    >
                      {text.body}
                    </ListItem>
                  );
                })}
                {hasMore && <TextButton onClick={loadMore}>{commonT("loadMore")}</TextButton>}
              </Stack>
            ) : (
              <EmptyState>{t("emptyHistory")}</EmptyState>
            )}
          </Panel>
        </>
      )}

      {section === "automations" && <AutomationsPanel projectId={projectId} />}
    </Stack>
  );
}
