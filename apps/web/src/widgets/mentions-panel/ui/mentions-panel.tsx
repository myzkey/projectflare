import { Badge, EmptyState, NotificationList, Panel, TextButton } from "@projectflare/ui";
import { InboxNotificationItem, useInbox, useMarkNotificationRead } from "@/entities/inbox";
import { useSession } from "@/entities/project";
import type { InboxNotification } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { navigate } from "@/shared/routing";
import { mentionsPanelNs } from "../i18n";

/**
 * "For you": the signed-in person's latest unread notifications (mentions, comments on their tasks, tasks assigned
 * to them), each opening its task, and a link to the whole inbox. `limit`: how many to show (5).
 */
export function MentionsPanel({ limit = 5 }: { limit?: number }) {
  const { t } = useAppTranslation(mentionsPanelNs);
  const { workspace } = useSession();
  const workspaceId = workspace?.id ?? null;
  const { notifications, unreadCount, isPending } = useInbox(workspaceId, { unreadOnly: true, pageSize: limit });
  const markRead = useMarkNotificationRead(workspaceId);
  const open = (notification: InboxNotification) => {
    markRead.mutate({ id: notification.id });
    navigate({ view: "task", projectId: notification.project_id, taskId: notification.task_id });
  };

  return (
    <Panel title={t("title")} actions={unreadCount > 0 && <Badge tone="danger">{unreadCount}</Badge>}>
      {notifications.length ? (
        <NotificationList label={t("title")}>
          {notifications.slice(0, limit).map((notification) => (
            <InboxNotificationItem
              key={notification.id}
              notification={notification}
              onOpen={() => open(notification)}
            />
          ))}
        </NotificationList>
      ) : (
        !isPending && <EmptyState>{t("empty")}</EmptyState>
      )}
      <TextButton onClick={() => navigate({ view: "inbox", projectId: null, taskId: null })}>{t("viewAll")}</TextButton>
    </Panel>
  );
}
