import {
  Button,
  EmptyState,
  Field,
  Form,
  IconButton,
  Input,
  ItemList,
  ItemRow,
  ListSkeleton,
  Panel,
  Text,
} from "@projectflare/ui";
import { GitPullRequest, History, KeyRound, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  useDeleteRepository,
  useGitHubEvents,
  useGitHubRepositories,
  useGitHubWebhook,
  useLinkRepository,
  useRotateGitHubWebhookSecret,
} from "@/entities/integration";
import { usePermissions, useSession } from "@/entities/project";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { formatDate } from "@/shared/lib";
import { integrationsNs } from "../i18n";
import { LoadingRows, submit } from "./section-parts";

/** The project's GitHub repositories and the events received from them. */
export function GitHubSection({ projectId }: { projectId: string }) {
  const { t, locale } = useAppTranslation(integrationsNs);
  const { workspace } = useSession();
  const linkedRepositories = useGitHubRepositories(workspace?.id ?? null);
  const repositories = linkedRepositories.items.filter((repo) => repo.project_id === projectId);
  const { items: events, loading: eventsLoading } = useGitHubEvents(projectId);
  const { isWorkspaceAdmin } = usePermissions(projectId);
  const linkRepository = useLinkRepository(workspace?.id ?? null);
  const deleteRepository = useDeleteRepository(workspace?.id ?? null);
  const loadingRows = <LoadingRows />;

  return (
    <>
      <Panel
        icon={<GitPullRequest />}
        title={t("repositories")}
        meta={linkedRepositories.loading ? undefined : String(repositories.length)}
      >
        {/* Linking is the organization's (its admins'), as releasing is: the server refuses anyone else. */}
        {isWorkspaceAdmin ? (
          <Form
            layout="row"
            align="end"
            aria-label={t("linkRepository")}
            onSubmit={submit((text, options) =>
              linkRepository.mutate(
                { owner: text("owner"), name: text("name"), repositoryUrl: text("repositoryUrl"), projectId },
                options,
              ),
            )}
          >
            <Field label={t("owner")}>
              <Input name="owner" required />
            </Field>
            <Field label={t("repo")}>
              <Input name="name" required />
            </Field>
            <Field label={t("repositoryUrl")}>
              <Input name="repositoryUrl" type="url" placeholder="https://github.com/…" required />
            </Field>
            <Button type="submit" icon={<GitPullRequest />}>
              {t("linkRepository")}
            </Button>
          </Form>
        ) : (
          <Text as="p" tone="muted">
            {t("linkAdminsOnly")}
          </Text>
        )}
        {linkedRepositories.loading ? (
          loadingRows
        ) : repositories.length ? (
          <ItemList label={t("repositories")}>
            {repositories.map((repo) => (
              <ItemRow
                key={repo.id}
                title={`${repo.owner}/${repo.name}`}
                description={repo.repository_url}
                actions={
                  // Releasing is the organization's (its admins'): another organization may then link it.
                  isWorkspaceAdmin && (
                    <IconButton
                      size="sm"
                      variant="danger"
                      label={t("deleteRepository")}
                      icon={<Trash2 />}
                      disabled={deleteRepository.isPending}
                      onClick={() => {
                        if (window.confirm(t("deleteRepositoryConfirm", { name: `${repo.owner}/${repo.name}` })))
                          deleteRepository.mutate(repo.id);
                      }}
                    />
                  )
                }
              />
            ))}
          </ItemList>
        ) : (
          <EmptyState icon={<GitPullRequest />}>{t("emptyRepositories")}</EmptyState>
        )}
      </Panel>
      {isWorkspaceAdmin && <OrganizationWebhookPanel workspaceId={workspace?.id ?? null} />}
      <Panel
        icon={<History />}
        title={t("events")}
        meta={eventsLoading ? undefined : t("eventCount", { count: events.length })}
      >
        {eventsLoading ? (
          loadingRows
        ) : events.length ? (
          <ItemList label={t("events")}>
            {events.map((event) => (
              <ItemRow
                key={event.id}
                title={event.event_type}
                description={`${event.status} · ${formatDate(event.created_at, locale)}`}
              />
            ))}
          </ItemList>
        ) : (
          <EmptyState>{t("emptyEvents")}</EmptyState>
        )}
      </Panel>
    </>
  );
}

/**
 * The organization's own GitHub webhook URL and secret: deliveries to it reach only the organization's repositories.
 * The secret is shown once, when it is made; making another one replaces it at once.
 */
function OrganizationWebhookPanel({ workspaceId }: { workspaceId: string | null }) {
  const { t, locale } = useAppTranslation(integrationsNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const webhook = useGitHubWebhook(workspaceId, true);
  const rotate = useRotateGitHubWebhookSecret(workspaceId);
  const [secret, setSecret] = useState<string | null>(null);
  const configured = webhook.data?.configured ?? false;
  const url = webhook.data?.url ?? (webhook.data?.path ? `${location.origin}${webhook.data.path}` : null);

  return (
    <Panel icon={<KeyRound />} title={t("organizationWebhook")}>
      <Text size="xs" tone="subtle">
        {t("organizationWebhookHelp")}
      </Text>
      {webhook.isLoading ? (
        <ListSkeleton label={commonT("loadingContent")} rows={1} rowHeight="lg" framed={false} />
      ) : configured && url ? (
        <ItemList label={t("organizationWebhook")}>
          <ItemRow
            title={t("payloadUrl")}
            description={
              <Text size="xs" tone="subtle" mono={true} breakAnywhere={true}>
                {url}
              </Text>
            }
          />
          <ItemRow
            title={t("webhookSecret")}
            description={
              secret ? (
                <>
                  <Text size="xs" tone="subtle" mono={true} breakAnywhere={true}>
                    {secret}
                  </Text>
                  <Text size="xs">{t("webhookSecretOnce")}</Text>
                </>
              ) : (
                t("webhookSecretCreated", { date: formatDate(webhook.data?.created_at ?? "", locale) })
              )
            }
          />
        </ItemList>
      ) : (
        <EmptyState icon={<KeyRound />}>{t("emptyOrganizationWebhook")}</EmptyState>
      )}
      <div>
        <Button
          type="button"
          icon={<KeyRound />}
          disabled={rotate.isPending || webhook.isLoading}
          onClick={() => {
            if (configured && !window.confirm(t("rotateWebhookSecretConfirm"))) return;
            rotate.mutate(undefined, { onSuccess: (created) => setSecret(created.secret ?? null) });
          }}
        >
          {configured ? t("rotateWebhookSecret") : t("createWebhookSecret")}
        </Button>
      </div>
    </Panel>
  );
}
