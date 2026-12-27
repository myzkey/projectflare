/**
 * Notification channels' and project notifications' rows and core's NotificationChannel / Notification, both ways,
 * for D1 and PostgreSQL alike (the same columns): the one place that knows `notification_channels`' and
 * `notifications`' columns (snake_case, flags as 0/1).
 */
import type { Notification, NotificationChannel } from "@projectflare/core/domain/notification";
import type { Insertable } from "kysely";
import { type Database, sqlTimestamp } from "../database";

type NotificationChannelColumns = Database["notification_channels"];
type NotificationColumns = Database["notifications"];

export type NotificationChannelRow = {
  id: string;
  project_id: string;
  name: string;
  channel_type: string;
  target_url: string;
  enabled: number | string | boolean;
  created_at: string;
  updated_at: string;
};

export const notificationChannelColumns = [
  "id",
  "project_id",
  "name",
  "channel_type",
  "target_url",
  "enabled",
  "created_at",
  "updated_at",
] as const;

export function notificationChannelFromRow(row: NotificationChannelRow): NotificationChannel {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    // Checked when it was written (a CHECK mirrors core's channel types).
    channelType: row.channel_type as NotificationChannel["channelType"],
    targetUrl: row.target_url,
    enabled: row.enabled === true || Number(row.enabled) === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function notificationChannelToRow(channel: NotificationChannel): Insertable<NotificationChannelColumns> {
  return {
    id: channel.id,
    project_id: channel.projectId,
    name: channel.name,
    channel_type: channel.channelType,
    target_url: channel.targetUrl,
    enabled: channel.enabled ? 1 : 0,
    created_at: sqlTimestamp(channel.createdAt),
    updated_at: sqlTimestamp(channel.updatedAt),
  };
}

export type NotificationRow = {
  id: string;
  project_id: string;
  title: string;
  body: string;
  source: string;
  read_at: string | null;
  created_at: string;
};

export const notificationColumns = ["id", "project_id", "title", "body", "source", "read_at", "created_at"] as const;

export function notificationFromRow(row: NotificationRow): Notification {
  return {
    id: row.id,
    projectId: row.project_id,
    title: row.title,
    body: row.body,
    source: row.source,
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

/** A new notification's columns (unread). */
export function notificationToRow(notification: Notification): Insertable<NotificationColumns> {
  return {
    id: notification.id,
    project_id: notification.projectId,
    title: notification.title,
    body: notification.body,
    source: notification.source,
    created_at: sqlTimestamp(notification.createdAt),
  };
}
