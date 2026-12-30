import { apiTokenNameMaxLength } from "@projectflare/core/domain/api-token";
import {
  Badge,
  Button,
  CheckboxField,
  CodeBlock,
  EmptyState,
  Field,
  FieldRow,
  Fieldset,
  Form,
  Inline,
  Input,
  ItemList,
  ItemRow,
  Panel,
  Select,
  Stack,
  StaticField,
  Text,
} from "@projectflare/ui";
import { Copy, KeyRound, Plus } from "lucide-react";
import { useState } from "react";
import { useProjects, useSession } from "@/entities/project";
import type { ApiToken } from "@/shared/api";
import { commonNs, useAppTranslation, useLocale } from "@/shared/i18n";
import { formatDate, notify, serverTime } from "@/shared/lib";
import { useApiTokens, useCreateApiToken, useRevokeApiToken } from "../api/api-token-queries";
import { manageApiTokensNs } from "../i18n";

const lifetimes = [30, 90, 365] as const;

/** The signed-in person's API tokens for Remote MCP: create (shown once), list and revoke. */
export function ApiTokensPanel() {
  const { t } = useAppTranslation(manageApiTokensNs);
  const { workspace } = useSession();
  const workspaceId = workspace?.id ?? null;
  const { tokens } = useApiTokens(workspaceId);
  const [created, setCreated] = useState<string | null>(null);
  // The form opens on demand, so the panel leads with the endpoint and the tokens already issued.
  const [creating, setCreating] = useState(false);
  const endpoint = `${window.location.origin}/mcp`;

  return (
    <Panel icon={<KeyRound />} title={t("title")}>
      <Text size="sm" tone="subtle">
        {t("help")}
      </Text>
      <Endpoint url={endpoint} />
      {created ? (
        <CreatedToken token={created} endpoint={endpoint} onDone={() => setCreated(null)} />
      ) : creating ? (
        <CreateTokenForm
          workspaceId={workspaceId}
          onCreated={(token) => {
            setCreating(false);
            setCreated(token);
          }}
          onCancel={() => setCreating(false)}
        />
      ) : (
        <div>
          <Button variant="secondary" icon={<Plus />} onClick={() => setCreating(true)}>
            {t("create")}
          </Button>
        </div>
      )}
      <TokenList workspaceId={workspaceId} tokens={tokens} />
    </Panel>
  );
}

/** The MCP endpoint as text to copy, not a field to edit. */
function Endpoint({ url }: { url: string }) {
  const { t } = useAppTranslation(manageApiTokensNs);
  return (
    <StaticField
      label={t("endpoint")}
      value={url}
      mono={true}
      action={
        <Button
          variant="secondary"
          size="sm"
          icon={<Copy />}
          aria-label={`${t("copy")}: ${t("endpoint")}`}
          onClick={() => void navigator.clipboard?.writeText(url).then(() => notify.success(t("copied")))}
        >
          {t("copy")}
        </Button>
      }
    />
  );
}

function CreateTokenForm({
  workspaceId,
  onCreated,
  onCancel,
}: {
  workspaceId: string | null;
  onCreated(token: string): void;
  onCancel(): void;
}) {
  const { t } = useAppTranslation(manageApiTokensNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { projects } = useProjects();
  const create = useCreateApiToken(workspaceId);
  const [name, setName] = useState("");
  const [purpose, setPurpose] = useState<"general" | "ai_activity">("general");
  const [access, setAccess] = useState<"read" | "write">("read");
  // A recording token reports to the projects it names, and nothing else (docs/ai-activity.md).
  const recording = purpose === "ai_activity";
  const [allProjects, setAllProjects] = useState(true);
  const [chosen, setChosen] = useState<string[]>([]);
  const [days, setDays] = useState<number>(90);

  return (
    <Form
      aria-label={t("create")}
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim()) return notify.error(t("invalidName"));
        const everyProject = allProjects && !recording;
        if (!everyProject && !chosen.length) return notify.error(t("selectProjects"));
        create.mutate(
          {
            name: name.trim(),
            purpose,
            access_level: recording ? "write" : access,
            project_ids: everyProject ? null : chosen,
            expires_in_days: days,
          },
          {
            onSuccess: (result) => {
              setName("");
              onCreated(result.token);
            },
            onError: (error) => notify.error(error),
          },
        );
      }}
    >
      <Field label={t("name")}>
        <Input
          name="token-name"
          maxLength={apiTokenNameMaxLength}
          placeholder={t("namePlaceholder")}
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
        />
      </Field>
      <Field label={t("purpose")} hint={recording ? t("purposeRecordingHelp") : undefined}>
        <Select
          value={purpose}
          onChange={(event) => setPurpose(event.currentTarget.value as "general" | "ai_activity")}
        >
          <option value="general">{t("purposeGeneral")}</option>
          <option value="ai_activity">{t("purposeRecording")}</option>
        </Select>
      </Field>
      <FieldRow>
        {!recording && (
          <Field label={t("access")}>
            <Select value={access} onChange={(event) => setAccess(event.currentTarget.value as "read" | "write")}>
              <option value="read">{t("accessRead")}</option>
              <option value="write">{t("accessWrite")}</option>
            </Select>
          </Field>
        )}
        <Field label={t("expiresIn")}>
          <Select value={String(days)} onChange={(event) => setDays(Number(event.currentTarget.value))}>
            {lifetimes.map((count) => (
              <option key={count} value={count}>
                {t("days", { count })}
              </option>
            ))}
          </Select>
        </Field>
      </FieldRow>
      <Fieldset legend={t("projects")}>
        {!recording && (
          <CheckboxField
            label={t("allProjects")}
            checked={allProjects}
            onChange={(event) => setAllProjects(event.currentTarget.checked)}
          />
        )}
        {(!allProjects || recording) &&
          projects.map((project) => (
            <CheckboxField
              key={project.id}
              label={project.name}
              checked={chosen.includes(project.id)}
              onChange={(event) => {
                const checked = event.currentTarget.checked;
                setChosen((current) =>
                  checked ? [...current, project.id] : current.filter((id) => id !== project.id),
                );
              }}
            />
          ))}
      </Fieldset>
      <Inline gap="sm" justify="end">
        <Button variant="secondary" onClick={onCancel}>
          {commonT("cancel")}
        </Button>
        <Button type="submit" disabled={create.isPending || !name.trim()}>
          {t("create")}
        </Button>
      </Inline>
    </Form>
  );
}

function CreatedToken({ token, endpoint, onDone }: { token: string; endpoint: string; onDone(): void }) {
  const { t } = useAppTranslation(manageApiTokensNs);
  const config = JSON.stringify(
    { mcpServers: { projectflare: { type: "http", url: endpoint, headers: { Authorization: `Bearer ${token}` } } } },
    null,
    2,
  );
  return (
    <Stack gap="sm">
      <Text weight="semibold">{t("createdTitle")}</Text>
      <Text size="sm" tone="subtle">
        {t("createdHelp")}
      </Text>
      <Input readOnly={true} aria-label={t("createdTitle")} value={token} />
      <CodeBlock label={t("configLabel")}>{config}</CodeBlock>
      <Inline gap="sm">
        <Button
          variant="secondary"
          onClick={() => void navigator.clipboard?.writeText(token).then(() => notify.success(t("copied")))}
        >
          {t("copy")}
        </Button>
        <Button onClick={onDone}>{t("done")}</Button>
      </Inline>
    </Stack>
  );
}

function TokenList({ workspaceId, tokens }: { workspaceId: string | null; tokens: ApiToken[] }) {
  const { t } = useAppTranslation(manageApiTokensNs);
  const { locale } = useLocale();
  const revoke = useRevokeApiToken(workspaceId);
  const [now] = useState(() => Date.now());
  const date = (value: string) => formatDate(value, locale);
  if (!tokens.length) return <EmptyState>{t("empty")}</EmptyState>;
  return (
    <ItemList label={t("title")}>
      {tokens.map((token) => {
        const expired = serverTime(token.expires_at).getTime() <= now;
        const active = !token.revoked_at && !expired;
        return (
          <ItemRow
            key={token.id}
            title={token.name}
            dimmed={!active}
            description={`${token.token_prefix}… · ${t("expires", { date: date(token.expires_at) })} · ${
              token.last_used_at ? t("lastUsed", { date: date(token.last_used_at) }) : t("neverUsed")
            }`}
            badges={
              <>
                {token.purpose === "ai_activity" ? (
                  <Badge tone="brand">{t("purposeRecording")}</Badge>
                ) : (
                  <Badge>{token.access_level === "write" ? t("accessWrite") : t("accessRead")}</Badge>
                )}
                {token.revoked_at && <Badge>{t("revoked")}</Badge>}
                {!token.revoked_at && expired && <Badge>{t("expired")}</Badge>}
              </>
            }
            actions={
              active && (
                <Button
                  size="sm"
                  variant="danger"
                  disabled={revoke.isPending}
                  onClick={() => {
                    if (!window.confirm(t("revokeConfirm", { name: token.name }))) return;
                    revoke.mutate(token.id, {
                      onSuccess: () => notify.success(t("revokedMessage")),
                      onError: (error) => notify.error(error),
                    });
                  }}
                >
                  {t("revoke")}
                </Button>
              )
            }
          />
        );
      })}
    </ItemList>
  );
}
