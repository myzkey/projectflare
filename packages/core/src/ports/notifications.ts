import type { Notification, NotificationChannel } from "../domain/notification";
import type { Name, Text } from "../domain/values";
import type { Cursor } from "./pagination";
import type { Clock } from "./clock";

/** A notification as it is sent on: its title and body checked (`parseNotificationContent`). */
export type ProjectNotificationInput = {
  title: Name;
  body: Text;
  source: string;
};

/** A notification as asked for: the title and body as sent, checked by the use case. */
export type ProjectNotificationRequest = {
  title: unknown;
  body: unknown;
  source: string;
};

export type NotificationRepository = {
  listChannels(projectId: string): Promise<NotificationChannel[]>;
  /** Stores the channel as given, its times (the use case's clock) too. */
  createChannel(channel: NotificationChannel): Promise<void>;
  /** False when the project has no such channel. */
  deleteChannel(projectId: string, channelId: string): Promise<boolean>;
  listNotifications(projectId: string, limit: number, before?: Cursor | null): Promise<Notification[]>;
  /** Stores the notification as given, its `created_at` (the use case's clock) too. */
  createNotification(notification: Notification): Promise<void>;
};

export type NotificationDelivery = {
  send(channel: NotificationChannel, input: ProjectNotificationInput): Promise<void>;
};

export type NotificationUseCasePorts = {
  ids: {
    create(): string;
  };
  clock: Clock;
  notifications: NotificationRepository;
  delivery: NotificationDelivery;
};
