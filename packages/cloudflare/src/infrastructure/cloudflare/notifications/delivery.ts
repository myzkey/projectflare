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
  // Any text: what it is given is escaped for the channel, checked or not.
  input: { [K in keyof ProjectNotificationInput]: string },
) {
  // Titles and bodies come from task titles, GitHub issue titles, webhooks and display names: other people's text,
  // which must not mention a whole channel or carry a disguised link.
  if (channel.channel_type === "slack") {
    return {
      // The fallback for push notifications and screen readers is parsed like the blocks.
      text: `${escapeSlackText(input.title)}: ${escapeSlackText(input.body)}`,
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

  // title, body and source stay as written, for programs. text is for chat tools that post it as it comes
  // (Mattermost, Discord, Lark-compatible bots), so mentions and links in it are neutralised.
  return {
    text: escapeChatText(`${input.title}: ${input.body}`),
    title: input.title,
    body: input.body,
    source: input.source,
    projectflare: true,
  };
}

/** Slack's control characters escaped (no <!channel>, <@U…> or <url|label>), and plain @channel-like words broken up. */
export function escapeSlackText(value: string): string {
  return withoutMassMentions(value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;"));
}

/**
 * For chat tools that post text as it comes and may read Slack-compatible or Markdown syntax in it (Mattermost,
 * Discord's Slack-compatible URL, Lark-compatible bots). Such tools render HTML entities literally, so instead of
 * escaping, `<` and `>` become the look-alikes `‹` and `›`: no `<!channel>`, `<!here>`, `<@U…>`, `<url|label>` or Lark
 * `<at …>` tag survives. A zero-width space after `]` before `(`, `[` or `:` breaks Markdown masked links
 * (`[label](url)`, `[label][ref]`, `[ref]: url`), and plain @channel-like words are broken up.
 */
export function escapeChatText(value: string): string {
  return withoutMassMentions(
    value
      .replaceAll("<", "\u2039")
      .replaceAll(">", "\u203a")
      .replace(/\](?=[([:])/g, "]\u200b"),
  );
}

/**
 * @everyone, @here, @channel and @all with a zero-width space after the @, so no chat tool reads them as a mention
 * of everyone (Discord's Slack-compatible URL, Mattermost); and Lark's <at user_id="all"> tag likewise broken.
 */
export function withoutMassMentions(value: string): string {
  return value.replace(/(?<!\w)@(?=(everyone|here|channel|all)\b)/gi, "@\u200b").replace(/<(?=at\b)/gi, "<\u200b");
}
