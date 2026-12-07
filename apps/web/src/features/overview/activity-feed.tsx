import type { Locale, Messages, Notification } from "@projectflare/admin";
import { EmptyState, Feed, FeedGroup, FeedItem, TextButton } from "@projectflare/ui";
import { Bell, GitPullRequest, MessageSquare, Plus, RadioTower } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { formatTime } from "@/shared/format-date";
import { groupByDay } from "@/shared/group-by-day";
import { localizeNotification } from "@/shared/notifications/localize-notification";

type Appearance = { icon: ReactNode; tone: ComponentProps<typeof FeedItem>["tone"] };

function appearance(notification: Notification): Appearance {
  const source = notification.source.toLowerCase();
  const title = notification.title.toLowerCase();
  if (source.includes("github")) return { icon: <GitPullRequest />, tone: "info" };
  if (source.includes("webhook")) return { icon: <RadioTower />, tone: "warning" };
  if (title.includes("comment")) return { icon: <MessageSquare />, tone: "brand" };
  if (title.includes("created")) return { icon: <Plus />, tone: "success" };
  return { icon: <Bell />, tone: "neutral" };
}

export function ActivityFeed(props: {
  notifications: Notification[];
  hasMore: boolean;
  onLoadMore(): Promise<void>;
  messages: Messages;
  locale: Locale;
}) {
  if (!props.notifications.length) return <EmptyState>{props.messages.overview.emptyActivity}</EmptyState>;

  return (
    <Feed label={props.messages.overview.activity}>
      {groupByDay(props.notifications, props.messages, props.locale).map((group) => (
        <FeedGroup key={group.key} label={group.label}>
          {group.items.map((notification) => {
            const { icon, tone } = appearance(notification);
            const text = localizeNotification(notification, props.messages);
            return (
              <FeedItem
                key={notification.id}
                icon={icon}
                tone={tone}
                title={text.title}
                meta={formatTime(notification.created_at, props.locale)}
                unread={!notification.read_at}
              >
                {text.body}
              </FeedItem>
            );
          })}
        </FeedGroup>
      ))}
      {props.hasMore && (
        <TextButton onClick={() => void props.onLoadMore()}>{props.messages.overview.loadMore}</TextButton>
      )}
    </Feed>
  );
}
