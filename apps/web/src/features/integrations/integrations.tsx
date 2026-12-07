import type {
  GitHubEvent,
  GitHubRepository,
  Locale,
  Messages,
  Notification,
  NotificationChannel,
  Project,
  WebhookEndpoint,
  Workspace,
} from "@projectflare/admin";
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
import { formatDate } from "@/shared/format-date";
import { localizeNotification } from "@/shared/notifications/localize-notification";
import { priorities } from "@/shared/tasks/task-priorities";

const sections = ["github", "webhooks", "notifications"] as const;
type IntegrationSection = (typeof sections)[number];

export function Integrations(props: {
  project: Project;
  workspace: Workspace;
  githubRepos: GitHubRepository[];
  githubEvents: GitHubEvent[];
  webhookEndpoints: WebhookEndpoint[];
  notificationChannels: NotificationChannel[];
  notifications: Notification[];
  hasMoreNotifications: boolean;
  onLoadMoreNotifications(): Promise<void>;
  onCreateGitHubRepository(event: FormEvent<HTMLFormElement>): Promise<void>;
  onCreateWebhookEndpoint(event: FormEvent<HTMLFormElement>): Promise<void>;
  onCreateNotificationChannel(event: FormEvent<HTMLFormElement>): Promise<void>;
  messages: Messages;
  locale: Locale;
}) {
  const [section, setSection] = useQueryState("section", parseAsStringLiteral(sections).withDefault("github"));
  const linkedRepos = props.githubRepos.filter((repo) => repo.project_id === props.project.id);
  const m = props.messages.integrations;
  const labels: Record<IntegrationSection, string> = {
    github: "GitHub",
    webhooks: m.webhooks,
    notifications: m.notifications,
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
          <Panel icon={<GitPullRequest />} title={m.repositories} meta={String(linkedRepos.length)}>
            <Form layout="row" onSubmit={(event) => void props.onCreateGitHubRepository(event)}>
              <Input name="owner" placeholder={m.owner} aria-label={m.owner} required />
              <Input name="name" placeholder={m.repo} aria-label={m.repo} required />
              <Input name="repositoryUrl" placeholder={m.repositoryUrl} aria-label={m.repositoryUrl} required />
              <Button type="submit" icon={<GitPullRequest />}>
                {m.linkRepository}
              </Button>
            </Form>
            {linkedRepos.length ? (
              <Stack gap="sm">
                {linkedRepos.map((repo) => (
                  <ListItem key={repo.id} title={`${repo.owner}/${repo.name}`} meta={repo.repository_url} />
                ))}
              </Stack>
            ) : (
              <EmptyState>{m.emptyRepositories}</EmptyState>
            )}
          </Panel>
          <Panel icon={<History />} title={m.events} meta={m.eventCount(props.githubEvents.length)}>
            {props.githubEvents.length ? (
              <Stack gap="sm">
                {props.githubEvents.map((event) => (
                  <ListItem
                    key={event.id}
                    title={event.event_type}
                    meta={`${event.status} / ${formatDate(event.created_at, props.locale)}`}
                  />
                ))}
              </Stack>
            ) : (
              <EmptyState>{m.emptyEvents}</EmptyState>
            )}
          </Panel>
        </>
      )}

      {section === "webhooks" && (
        <Panel icon={<RadioTower />} title={m.endpoints} meta={m.endpointCount(props.webhookEndpoints.length)}>
          <Form layout="row" onSubmit={(event) => void props.onCreateWebhookEndpoint(event)}>
            <Input name="name" placeholder={m.endpointName} aria-label={m.endpointName} required />
            <Input name="source" placeholder={m.source} aria-label={m.source} />
            <Select name="defaultPriority" defaultValue="medium" aria-label={props.messages.overview.columnPriority}>
              {priorities.map((priority) => (
                <option key={priority} value={priority}>
                  {props.messages.priority[priority]}
                </option>
              ))}
            </Select>
            <Button type="submit" icon={<RadioTower />}>
              {m.createEndpoint}
            </Button>
          </Form>
          {props.webhookEndpoints.length ? (
            <Stack gap="sm">
              {props.webhookEndpoints.map((endpoint) => (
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
            <EmptyState>{m.emptyEndpoints}</EmptyState>
          )}
        </Panel>
      )}

      {section === "notifications" && (
        <>
          <Panel icon={<Bell />} title={m.channels} meta={String(props.notificationChannels.length)}>
            <Form layout="row" onSubmit={(event) => void props.onCreateNotificationChannel(event)}>
              <Input name="name" placeholder={m.channelName} aria-label={m.channelName} required />
              <Select name="channel_type" defaultValue="slack" aria-label={m.channelName}>
                <option value="slack">slack</option>
                <option value="webhook">webhook</option>
                <option value="lark">lark</option>
              </Select>
              <Input name="target_url" placeholder={m.slackWebhookUrl} aria-label={m.targetUrl} required />
              <Button type="submit" icon={<Bell />}>
                {m.addChannel}
              </Button>
            </Form>
            {props.notificationChannels.length ? (
              <Stack gap="sm">
                {props.notificationChannels.map((channel) => (
                  <ListItem
                    key={channel.id}
                    title={channel.name}
                    meta={`${channel.channel_type} / ${channel.target_url}`}
                  />
                ))}
              </Stack>
            ) : (
              <EmptyState>{m.emptyChannels}</EmptyState>
            )}
          </Panel>
          <Panel
            icon={<History />}
            title={m.history}
            meta={m.unreadCount(props.notifications.filter((item) => !item.read_at).length)}
          >
            {props.notifications.length ? (
              <Stack gap="sm">
                {props.notifications.map((notification) => {
                  const text = localizeNotification(notification, props.messages);
                  return (
                    <ListItem
                      key={notification.id}
                      title={text.title}
                      meta={`${notification.source} / ${formatDate(notification.created_at, props.locale)}`}
                    >
                      {text.body}
                    </ListItem>
                  );
                })}
                {props.hasMoreNotifications && (
                  <TextButton onClick={() => void props.onLoadMoreNotifications()}>
                    {props.messages.overview.loadMore}
                  </TextButton>
                )}
              </Stack>
            ) : (
              <EmptyState>{m.emptyHistory}</EmptyState>
            )}
          </Panel>
        </>
      )}
    </Stack>
  );
}
