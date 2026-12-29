import {
  Button,
  EmptyState,
  Field,
  Form,
  IconButton,
  Input,
  ItemList,
  ItemRow,
  Panel,
  Select,
  Text,
  TextButton,
} from "@projectflare/ui";
import { Bell, History, Trash2 } from "lucide-react";
import {
  useCreateNotificationChannel,
  useDeleteNotificationChannel,
  useNotificationChannels,
} from "@/entities/integration";
import { useLocalizeNotification, useNotifications } from "@/entities/notification";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { formatDate } from "@/shared/lib";
import { integrationsNs } from "../i18n";
import { LoadingRows, submit } from "./section-parts";

/** The project's notification channels and the notifications sent. */
export function NotificationsSection({ projectId }: { projectId: string }) {
  const { t, locale } = useAppTranslation(integrationsNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { items: channels, loading: channelsLoading } = useNotificationChannels(projectId);
  const { notifications, hasMore, loadMore, isPending: historyLoading } = useNotifications(projectId);
  const localize = useLocalizeNotification();
  const createChannel = useCreateNotificationChannel(projectId);
  const deleteChannel = useDeleteNotificationChannel(projectId);
  const loadingRows = <LoadingRows />;

  return (
    <>
      <Panel icon={<Bell />} title={t("channels")} meta={channelsLoading ? undefined : String(channels.length)}>
        <Form
          layout="row"
          align="end"
          aria-label={t("addChannel")}
          onSubmit={submit((text, options) =>
            createChannel.mutate(
              { name: text("name"), channelType: text("channel_type"), targetUrl: text("target_url") },
              options,
            ),
          )}
        >
          <Field label={t("channelName")}>
            <Input name="name" required />
          </Field>
          <Field label={t("channelType")}>
            <Select name="channel_type" defaultValue="slack">
              <option value="slack">Slack</option>
              <option value="webhook">Webhook</option>
              <option value="lark">Lark</option>
            </Select>
          </Field>
          <Field label={t("targetUrl")}>
            <Input name="target_url" type="url" placeholder={t("slackWebhookUrl")} required />
          </Field>
          <Button type="submit" icon={<Bell />}>
            {t("addChannel")}
          </Button>
        </Form>
        {channelsLoading ? (
          loadingRows
        ) : channels.length ? (
          <ItemList label={t("channels")}>
            {channels.map((channel) => (
              <ItemRow
                key={channel.id}
                title={channel.name}
                actions={
                  <IconButton
                    size="sm"
                    variant="danger"
                    label={t("deleteChannel")}
                    icon={<Trash2 />}
                    disabled={deleteChannel.isPending}
                    onClick={() => {
                      if (window.confirm(t("deleteChannelConfirm", { name: channel.name })))
                        deleteChannel.mutate(channel.id);
                    }}
                  />
                }
                description={`${channel.channel_type} · ${channel.target_url}`}
              />
            ))}
          </ItemList>
        ) : (
          <EmptyState icon={<Bell />}>{t("emptyChannels")}</EmptyState>
        )}
      </Panel>
      <Panel icon={<History />} title={t("history")}>
        {historyLoading ? (
          loadingRows
        ) : notifications.length ? (
          <>
            <ItemList label={t("history")}>
              {notifications.map((notification) => {
                const text = localize(notification);
                return (
                  <ItemRow
                    key={notification.id}
                    title={text.title}
                    description={
                      <>
                        <span>{`${notification.source} · ${formatDate(notification.created_at, locale)}`}</span>
                        {text.body && <Text size="sm">{text.body}</Text>}
                      </>
                    }
                  />
                );
              })}
            </ItemList>
            {hasMore && <TextButton onClick={loadMore}>{commonT("loadMore")}</TextButton>}
          </>
        ) : (
          <EmptyState>{t("emptyHistory")}</EmptyState>
        )}
      </Panel>
    </>
  );
}
