import type { NotificationChannel } from "@projectflare/core/domain/notification";
import type {
  NotificationDelivery,
  NotificationRepository,
  NotificationUseCasePorts,
  ProjectNotificationInput,
} from "@projectflare/core/ports/notifications";
import { database } from "../database";
import type { Env } from "../../cloudflare/env";
import { createNotificationDelivery } from "../../cloudflare/notifications/delivery";
import { systemClock } from "../../clock";
import {
  notificationChannelColumns,
  notificationChannelFromRow,
  type NotificationChannelRow,
  notificationChannelToRow,
  notificationColumns,
  notificationFromRow,
  type NotificationRow,
  notificationToRow,
} from "./notification-mapper";

export function createNotificationUseCasePorts(env: Env): NotificationUseCasePorts {
  return {
    ids: {
      create: () => crypto.randomUUID(),
    },
    clock: systemClock,
    notifications: createD1NotificationRepository(env),
    delivery: createNotificationDelivery(),
  };
}

export function createD1NotificationRepository(env: Env): NotificationRepository {
  const db = () => database(env).db;
  return {
    listChannels: async (projectId) => {
      const rows = (await db()
        .selectFrom("notification_channels")
        .select(notificationChannelColumns)
        .where("project_id", "=", projectId)
        .orderBy("created_at", "desc")
        .orderBy("id", "desc")
        .execute()) as NotificationChannelRow[];
      return rows.map(notificationChannelFromRow);
    },
    createChannel: async (channel) => {
      await db().insertInto("notification_channels").values(notificationChannelToRow(channel)).execute();
    },
    deleteChannel: async (projectId, id) => {
      const deleted = await database(env)
        .db.deleteFrom("notification_channels")
        .where("id", "=", id)
        .where("project_id", "=", projectId)
        .returning("id")
        .execute();
      return deleted.length > 0;
    },
    listNotifications: async (projectId, limit, before) => {
      let query = db().selectFrom("notifications").select(notificationColumns).where("project_id", "=", projectId);
      // Keyset paging: only notifications older than the cursor (ties on created_at broken by id).
      if (before?.createdAt != null) {
        const { createdAt, id } = before;
        query = query.where((eb) =>
          eb.or([eb("created_at", "<", createdAt), eb.and([eb("created_at", "=", createdAt), eb("id", "<", id)])]),
        );
      }
      const rows = await query.orderBy("created_at", "desc").orderBy("id", "desc").limit(limit).execute();
      return (rows as NotificationRow[]).map(notificationFromRow);
    },
    createNotification: async (notification) => {
      await db()
        .insertInto("notifications")
        .values(notificationToRow(notification))
        // Made once: a notification with a fixed id that is sent again (an automation's retry) is not doubled.
        .onConflict((oc) => oc.column("id").doNothing())
        .execute();
    },
  };
}

export function createNoopNotificationDelivery(): NotificationDelivery {
  return {
    send: async (_channel: NotificationChannel, _input: ProjectNotificationInput) => {},
  };
}
