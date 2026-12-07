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
import { Button, CardGrid, FieldRow, Form, Input, ListItem, Panel, Select, Stack, Text } from "@projectflare/ui";
import { Bell, GitPullRequest, RadioTower } from "lucide-react";
import type { FormEvent } from "react";
import { formatDate } from "@/shared/format-date";
import { priorities } from "@/shared/tasks/task-priorities";

export function Integrations(props: {
  project: Project;
  workspace: Workspace;
  githubRepos: GitHubRepository[];
  githubEvents: GitHubEvent[];
  webhookEndpoints: WebhookEndpoint[];
  notificationChannels: NotificationChannel[];
  notifications: Notification[];
  onCreateGitHubRepository(event: FormEvent<HTMLFormElement>): Promise<void>;
  onCreateWebhookEndpoint(event: FormEvent<HTMLFormElement>): Promise<void>;
  onCreateNotificationChannel(event: FormEvent<HTMLFormElement>): Promise<void>;
  messages: Messages;
  locale: Locale;
}) {
  const linkedRepos = props.githubRepos.filter((repo) => repo.project_id === props.project.id);

  return (
    <CardGrid>
      <Panel
        icon={<GitPullRequest />}
        title="GitHub"
        meta={props.messages.integrations.eventCount(props.githubEvents.length)}
      >
        <Form onSubmit={(event) => void props.onCreateGitHubRepository(event)}>
          <FieldRow>
            <Input name="owner" placeholder={props.messages.integrations.owner} required />
            <Input name="name" placeholder={props.messages.integrations.repo} required />
          </FieldRow>
          <Input name="repositoryUrl" placeholder={props.messages.integrations.repositoryUrl} required />
          <Button type="submit" icon={<GitPullRequest />} fullWidth={true}>
            {props.messages.integrations.linkRepository}
          </Button>
        </Form>
        <Stack gap="sm">
          {linkedRepos.map((repo) => (
            <ListItem key={repo.id} title={`${repo.owner}/${repo.name}`} meta={repo.repository_url} />
          ))}
          {props.githubEvents.map((event) => (
            <ListItem
              key={event.id}
              title={event.event_type}
              meta={`${event.status} / ${formatDate(event.created_at, props.locale)}`}
            />
          ))}
        </Stack>
      </Panel>

      <Panel
        icon={<RadioTower />}
        title={props.messages.integrations.genericWebhooks}
        meta={props.messages.integrations.endpointCount(props.webhookEndpoints.length)}
      >
        <Form onSubmit={(event) => void props.onCreateWebhookEndpoint(event)}>
          <Input name="name" placeholder={props.messages.integrations.endpointName} required />
          <FieldRow>
            <Input name="source" placeholder={props.messages.integrations.source} />
            <Select name="defaultPriority" defaultValue="medium">
              {priorities.map((priority) => (
                <option key={priority} value={priority}>
                  {props.messages.priority[priority]}
                </option>
              ))}
            </Select>
          </FieldRow>
          <Button type="submit" icon={<RadioTower />} fullWidth={true}>
            {props.messages.integrations.createEndpoint}
          </Button>
        </Form>
        <Stack gap="sm">
          {props.webhookEndpoints.map((endpoint) => (
            <ListItem
              key={endpoint.id}
              title={endpoint.name}
              meta={
                <Text
                  size="xs"
                  tone="muted"
                  mono={true}
                >{`${location.origin}/api/webhooks/generic/${endpoint.id}`}</Text>
              }
            />
          ))}
        </Stack>
      </Panel>

      <Panel
        icon={<Bell />}
        title={props.messages.integrations.notifications}
        meta={props.messages.integrations.unreadCount(props.notifications.filter((item) => !item.read_at).length)}
      >
        <Form onSubmit={(event) => void props.onCreateNotificationChannel(event)}>
          <Input name="name" placeholder={props.messages.integrations.channelName} required />
          <FieldRow layout="narrow-start">
            <Select name="channel_type" defaultValue="slack">
              <option value="slack">slack</option>
              <option value="webhook">webhook</option>
              <option value="lark">lark</option>
            </Select>
            <Input name="target_url" placeholder={props.messages.integrations.slackWebhookUrl} required />
          </FieldRow>
          <Button type="submit" icon={<Bell />} fullWidth={true}>
            {props.messages.integrations.addChannel}
          </Button>
        </Form>
        <Stack gap="sm">
          {props.notificationChannels.map((channel) => (
            <ListItem key={channel.id} title={channel.name} meta={`${channel.channel_type} / ${channel.target_url}`} />
          ))}
          {props.notifications.map((notification) => (
            <ListItem
              key={notification.id}
              title={notification.title}
              meta={`${notification.source} / ${formatDate(notification.created_at, props.locale)}`}
            >
              {notification.body}
            </ListItem>
          ))}
        </Stack>
      </Panel>
    </CardGrid>
  );
}
