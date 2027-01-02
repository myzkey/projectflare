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
  StaticField,
  Text,
} from "@projectflare/ui";
import { Copy, RadioTower, Trash2 } from "lucide-react";
import { useState } from "react";
import { useCreateWebhookEndpoint, useDeleteWebhookEndpoint, useWebhookEndpoints } from "@/entities/integration";
import { priorities, taskNs } from "@/entities/task";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { notify } from "@/shared/lib";
import { integrationsNs } from "../i18n";
import { LoadingRows, submit } from "./section-parts";

/** The project's generic webhook endpoints, which make tasks from what is posted to them. */
export function WebhooksSection({ projectId }: { projectId: string }) {
  const { t } = useAppTranslation(integrationsNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { items: endpoints, loading: endpointsLoading } = useWebhookEndpoints(projectId);
  const createEndpoint = useCreateWebhookEndpoint(projectId);
  const deleteEndpoint = useDeleteWebhookEndpoint(projectId);
  // The token of the endpoint just made. The server gives it once, so it stays here until it is dismissed.
  const [created, setCreated] = useState<{ name: string; token: string } | null>(null);
  const loadingRows = <LoadingRows />;

  return (
    <Panel
      icon={<RadioTower />}
      title={t("endpoints")}
      meta={endpointsLoading ? undefined : t("endpointCount", { count: endpoints.length })}
    >
      <Form
        layout="row"
        align="end"
        aria-label={t("createEndpoint")}
        onSubmit={submit((text, options) =>
          createEndpoint.mutate(
            { name: text("name"), source: text("source"), defaultPriority: text("defaultPriority") },
            {
              onSuccess: (endpoint) => {
                options.onSuccess();
                setCreated(endpoint.token ? { name: endpoint.name, token: endpoint.token } : null);
              },
            },
          ),
        )}
      >
        <Field label={t("endpointName")}>
          <Input name="name" required />
        </Field>
        <Field label={t("source")}>
          <Input name="source" />
        </Field>
        <Field label={taskT("field.priority")}>
          <Select name="defaultPriority" defaultValue="medium">
            {priorities.map((priority) => (
              <option key={priority} value={priority}>
                {taskT(`priority.${priority}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="submit" icon={<RadioTower />}>
          {t("createEndpoint")}
        </Button>
      </Form>
      {created && (
        <StaticField
          label={t("newToken", { name: created.name })}
          value={created.token}
          mono={true}
          hint={t("tokenOnce")}
          action={
            <>
              <Button
                variant="secondary"
                size="sm"
                icon={<Copy />}
                onClick={() =>
                  void navigator.clipboard
                    ?.writeText(created.token)
                    .then(() => notify.success(t("copied")))
                    .catch(notify.error)
                }
              >
                {t("copy")}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setCreated(null)}>
                {commonT("dismiss")}
              </Button>
            </>
          }
        />
      )}
      {endpointsLoading ? (
        loadingRows
      ) : endpoints.length ? (
        <>
          <Text size="xs" tone="subtle">
            {t("idempotencyHint")}
          </Text>
          <ItemList label={t("endpoints")}>
            {endpoints.map((endpoint) => (
              <ItemRow
                key={endpoint.id}
                title={endpoint.name}
                actions={
                  <IconButton
                    size="sm"
                    variant="danger"
                    label={t("deleteEndpoint")}
                    icon={<Trash2 />}
                    disabled={deleteEndpoint.isPending}
                    onClick={() => {
                      if (window.confirm(t("deleteEndpointConfirm", { name: endpoint.name })))
                        deleteEndpoint.mutate(endpoint.id);
                    }}
                  />
                }
                description={
                  <Text size="xs" tone="subtle" mono={true} breakAnywhere={true}>
                    {`${location.origin}/api/webhooks/generic/${endpoint.id}`}
                  </Text>
                }
              />
            ))}
          </ItemList>
        </>
      ) : (
        <EmptyState icon={<RadioTower />}>{t("emptyEndpoints")}</EmptyState>
      )}
    </Panel>
  );
}
