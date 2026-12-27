import { ApplicationError } from "../../domain/errors";
import { checkOutboundUrl, maskedUrl } from "../../domain/outbound-url";
import {
  type Notification,
  type NotificationChannel,
  parseNotificationChannelInput,
  parseNotificationContent,
} from "../../domain/notification";
import type {
  NotificationUseCasePorts,
  ProjectNotificationInput,
  ProjectNotificationRequest,
} from "../../ports/notifications";
import type { Cursor } from "../../ports/pagination";

export async function listNotificationChannelsUseCase(
  projectId: string,
  ports: NotificationUseCasePorts,
): Promise<NotificationChannel[]> {
  return (await ports.notifications.listChannels(projectId)).map(publicChannel);
}

/** Without the secret part of the URL. */
const publicChannel = (channel: NotificationChannel): NotificationChannel => ({
  ...channel,
  target_url: maskedUrl(channel.target_url),
});

export async function createNotificationChannelUseCase(
  input: {
    projectId: string;
    name?: unknown;
    channelType?: unknown;
    targetUrl?: unknown;
  },
  ports: NotificationUseCasePorts,
): Promise<NotificationChannel> {
  const { name, channelType } = parseNotificationChannelInput({ name: input.name, channelType: input.channelType });
  const sentUrl = input.targetUrl;
  if (sentUrl === undefined || sentUrl === null || (typeof sentUrl === "string" && !sentUrl.trim())) {
    throw new ApplicationError("notification_target_url_required", 400, { field: "targetUrl" });
  }
  const channel: NotificationChannel = {
    id: ports.ids.create(),
    project_id: input.projectId,
    name,
    channel_type: channelType,
    target_url: checkOutboundUrl(sentUrl, "invalid_notification_target_url", "targetUrl"),
    enabled: 1,
    created_at: ports.clock.now(),
    updated_at: ports.clock.now(),
  };

  await ports.notifications.createChannel(channel);
  return publicChannel(channel);
}

export async function deleteNotificationChannelUseCase(
  input: { projectId: string; channelId: string },
  ports: NotificationUseCasePorts,
): Promise<void> {
  if (!(await ports.notifications.deleteChannel(input.projectId, input.channelId))) {
    throw new ApplicationError("notification_channel_not_found", 404);
  }
}

export async function listNotificationsUseCase(
  projectId: string,
  ports: NotificationUseCasePorts,
  limit = 30,
  before: Cursor | null = null,
): Promise<Notification[]> {
  const pageSize = Number.isFinite(limit) ? Math.min(Math.max(Math.floor(limit), 1), 100) : 30;
  return ports.notifications.listNotifications(projectId, pageSize, before);
}

/**
 * Records a notification and sends it to the project's channels. Its title and body are checked here
 * (`parseNotificationContent`), however it is sent: REST, MCP, automations and the app's own notifications.
 */
export async function notifyProjectUseCase(
  projectId: string,
  input: ProjectNotificationRequest,
  ports: NotificationUseCasePorts,
  /** A fixed id makes the notification once only: sent again with it, no second one is made (automations). */
  options: { id?: string } = {},
): Promise<Notification> {
  const content = parseNotificationContent(input);
  const notification: Notification = {
    id: options.id ?? ports.ids.create(),
    project_id: projectId,
    title: content.title,
    body: content.body,
    source: input.source,
    read_at: null,
    created_at: ports.clock.now(),
  };

  await ports.notifications.createNotification(notification);
  const channels = await ports.notifications.listChannels(projectId);
  const message: ProjectNotificationInput = { ...content, source: input.source };
  await Promise.all(
    channels.filter((channel) => channel.enabled).map((channel) => ports.delivery.send(channel, message)),
  );
  return notification;
}
