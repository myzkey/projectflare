/**
 * How HTTP shows notification channels and a project's notifications: core's NotificationChannel and Notification as
 * the JSON clients have always read (snake_case keys, which `json()` turns into camelCase on the way out, as it does
 * for every answer; a channel's `enabled` as 0 or 1). The one place that knows this shape.
 */
import type { Notification, NotificationChannel } from "@projectflare/core/domain/notification";

export type NotificationChannelJson = {
  id: string;
  project_id: string;
  name: string;
  channel_type: NotificationChannel["channelType"];
  target_url: string;
  enabled: 0 | 1;
  created_at: string;
  updated_at: string;
};

export function presentNotificationChannel(channel: NotificationChannel): NotificationChannelJson {
  return {
    id: channel.id,
    project_id: channel.projectId,
    name: channel.name,
    channel_type: channel.channelType,
    target_url: channel.targetUrl,
    enabled: channel.enabled ? 1 : 0,
    created_at: channel.createdAt,
    updated_at: channel.updatedAt,
  };
}

export function presentNotificationChannels(channels: NotificationChannel[]): NotificationChannelJson[] {
  return channels.map(presentNotificationChannel);
}

export function presentNotifications(notifications: Notification[]) {
  return notifications.map((notification) => ({
    id: notification.id,
    project_id: notification.projectId,
    title: notification.title,
    body: notification.body,
    source: notification.source,
    read_at: notification.readAt,
    created_at: notification.createdAt,
  }));
}
