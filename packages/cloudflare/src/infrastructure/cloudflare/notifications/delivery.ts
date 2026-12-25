import type { NotificationChannel } from "@projectflare/core/domain/notification";
import { postToUserUrl } from "../outbound";
import type { NotificationDelivery, ProjectNotificationInput } from "@projectflare/core/ports/notifications";

export function createNotificationDelivery(): NotificationDelivery {
  return {
    send: async (channel, input) => {
      const payload = notificationPayloadFor(channel, input);

      try {
        await postToUserUrl(channel.target_url, payload);
      } catch (error) {
        // The message only: the URL is a secret.
        console.warn(`notification channel ${channel.id} failed: ${error instanceof Error ? error.message : error}`);
      }
    },
  };
}

export function notificationPayloadFor(
  channel: Pick<NotificationChannel, "channel_type">,
  input: ProjectNotificationInput,
) {
  if (channel.channel_type === "slack") {
    return {
      text: `${input.title}: ${input.body}`,
      blocks: [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*${escapeSlackText(input.title)}*\n${escapeSlackText(input.body)}`,
          },
        },
        {
          type: "context",
          elements: [
            {
              type: "mrkdwn",
              text: `ProjectFlare / ${escapeSlackText(input.source)}`,
            },
          ],
        },
      ],
    };
  }

  return {
    text: `${input.title}: ${input.body}`,
    title: input.title,
    body: input.body,
    source: input.source,
    projectflare: true,
  };
}

function escapeSlackText(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
