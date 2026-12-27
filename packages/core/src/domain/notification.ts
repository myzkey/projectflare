import { invalid, type Name, parseEnum, parseName, parseText, type Text } from "./values";

export type NotificationChannel = {
  id: string;
  project_id: string;
  name: string;
  channel_type: "webhook" | "slack" | "lark";
  target_url: string;
  enabled: number;
  created_at: string;
  updated_at: string;
};

export type Notification = {
  id: string;
  project_id: string;
  title: string;
  body: string;
  source: string;
  read_at: string | null;
  created_at: string;
};

/** The longest notification title and body in characters (docs/limits.md), however it is sent. */
export const notificationLimits = { title: 200, body: 10_000, channelName: 120 } as const;

/** The kinds of notification channel: each formats its message for its service. */
export const notificationChannelTypes = ["webhook", "slack", "lark"] as const;

/** A notification as sent: a one-line title and a body, each trimmed and not blank. */
export type NotificationContent = { title: Name; body: Text };

/**
 * A notification's title and body, however it is sent (REST, MCP, automations, the app itself): the title a Name of
 * at most 200 characters, the body trimmed Text of at most 10,000, neither blank
 * (`notification_title_and_body_required`).
 */
export function parseNotificationContent(input: { title: unknown; body: unknown }): NotificationContent {
  const codes = { required: "notification_title_and_body_required" };
  const title = parseName(input.title, { field: "title", max: notificationLimits.title, codes });
  if (typeof input.body !== "string") invalid("invalid_field", "body");
  const body = parseText(input.body.trim(), { field: "body", max: notificationLimits.body, codes });
  if (!body) invalid(codes.required, "body");
  return { title, body };
}

/** What a new notification channel is made from: a name, one of the channel types, and an outbound https URL. */
export type NotificationChannelInput = {
  name: Name;
  channelType: (typeof notificationChannelTypes)[number];
};

/**
 * A channel's name and type as sent. The name may be left out (the type's name is used), else a Name of at most 120
 * characters; the type may be left out (webhook), else one of `notificationChannelTypes` (`invalid_channel_type`).
 */
export function parseNotificationChannelInput(input: {
  name: unknown;
  channelType: unknown;
}): NotificationChannelInput {
  const channelType =
    input.channelType === undefined || input.channelType === null || input.channelType === ""
      ? "webhook"
      : parseEnum(input.channelType, notificationChannelTypes, { field: "channelType", code: "invalid_channel_type" });
  const name =
    input.name === undefined || input.name === null || (typeof input.name === "string" && !input.name.trim())
      ? parseName(`${channelType} channel`, { field: "name", max: notificationLimits.channelName })
      : parseName(input.name, { field: "name", max: notificationLimits.channelName });
  return { name, channelType };
}
