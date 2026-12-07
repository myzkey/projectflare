import type { Locale, Messages, Notification } from "@projectflare/admin";
import { EmptyState, Feed, FeedGroup, FeedItem, TextButton } from "@projectflare/ui";
import { Bell, GitPullRequest, MessageSquare, Plus, RadioTower } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { formatShortDate, formatTime, localDayKey } from "@/shared/format-date";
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

  const today = localDayKey(new Date());
  const yesterday = localDayKey(new Date(Date.now() - 86_400_000));
  const groups = new Map<string, Notification[]>();
  for (const notification of [...props.notifications].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    const day = localDayKey(notification.created_at);
    groups.set(day, [...(groups.get(day) ?? []), notification]);
  }

  const dayLabel = (day: string) => {
    if (day === today) return props.messages.overview.today;
    if (day === yesterday) return props.messages.overview.yesterday;
    return formatShortDate(day, props.locale);
  };

  return (
    <Feed label={props.messages.overview.activity}>
      {[...groups].map(([day, items]) => (
        <FeedGroup key={day} label={dayLabel(day)}>
          {items.map((notification) => {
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
