import { Button, Dialog, Field, Form, Input, Select, Stack, Text, Toast } from "@projectflare/ui";
import { Copy, Send, UserPlus } from "lucide-react";
import { useCallback, useState } from "react";
import { invitableRoles, memberNs, projectRoles, useInvite, useMemberErrorMessage } from "@/entities/member";
import type { InvitationResult, ProjectRole, WorkspaceRole } from "@/shared/api";
import { commonNs, type Locale, useAppTranslation } from "@/shared/i18n";
import { formatDate, notify } from "@/shared/lib";
import { inviteMemberNs } from "../i18n";

/**
 * Invites someone by email. In a project the person joins it with the chosen project role;
 * in the organization settings an admin also picks their organization role.
 * When no email could be sent, the invitation link is shown to share by hand.
 * Pages open it from a button with InviteButton.
 */
export function InviteForm(props: { workspaceId: string | null; projectId?: string | null; canChooseRole?: boolean }) {
  const { t, locale } = useAppTranslation(inviteMemberNs);
  const { t: memberT } = useAppTranslation(memberNs);
  const errorMessage = useMemberErrorMessage();
  const invite = useInvite(props.workspaceId);
  const [result, setResult] = useState<(InvitationResult & { email: string }) | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <Stack gap="sm">
      <Form
        aria-label={t("title")}
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          const email = String(data.get("email") ?? "").trim();
          setError(null);
          invite.mutate(
            {
              email,
              role: (data.get("role") as Extract<WorkspaceRole, "admin" | "member">) ?? "member",
              projectId: props.projectId ?? null,
              projectRole: props.projectId ? ((data.get("projectRole") as ProjectRole) ?? "editor") : null,
            },
            {
              onSuccess: (value) => {
                setResult({ ...value, email });
                form.reset();
              },
              onError: (failure) => setError(errorMessage(failure)),
            },
          );
        }}
      >
        <Field label={t("email")}>
          <Input name="email" type="email" required={true} placeholder="name@example.com" />
        </Field>
        {props.canChooseRole && (
          <Field label={memberT("role")}>
            <Select name="role" defaultValue="member">
              {invitableRoles.map((role) => (
                <option key={role} value={role}>
                  {memberT(`workspaceRole.${role}`)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {props.projectId && (
          <Field label={memberT("projectRoleLabel")}>
            <Select name="projectRole" defaultValue="editor">
              {projectRoles.map((role) => (
                <option key={role} value={role}>
                  {memberT(`projectRole.${role}`)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Text size="xs" tone="subtle">
          {t("hint")}
        </Text>
        <Button type="submit" icon={<Send />} disabled={invite.isPending}>
          {t("send")}
        </Button>
      </Form>
      {error && (
        <Toast tone="error" live={true}>
          {error}
        </Toast>
      )}
      {result && <InviteResult result={result} locale={locale} />}
    </Stack>
  );
}

function InviteResult({ result, locale }: { result: InvitationResult & { email: string }; locale: Locale }) {
  const { t } = useAppTranslation(inviteMemberNs);
  if (result.status === "added") {
    return (
      <Toast tone="success" live={true}>
        {t("added", { email: result.email })}
      </Toast>
    );
  }
  if (result.email_sent || !result.invite_url) {
    return (
      <Toast tone="success" live={true}>
        {t("sent", { email: result.email })}
      </Toast>
    );
  }
  const url = result.invite_url;
  return (
    <Stack gap="xs">
      <Text size="sm" tone="warning">
        {t("notSent", {
          email: result.email,
          date: result.invitation ? formatDate(result.invitation.expires_at, locale) : "",
        })}
      </Text>
      <Form
        layout="row"
        onSubmit={(event) => {
          event.preventDefault();
          void navigator.clipboard?.writeText(url).then(() => notify.success(t("copied")));
        }}
      >
        <Input readOnly={true} value={url} aria-label={t("link")} onFocus={(event) => event.currentTarget.select()} />
        <Button type="submit" variant="secondary" icon={<Copy />}>
          {t("copy")}
        </Button>
      </Form>
    </Stack>
  );
}

/** A button that opens the invite form in a dialog, for the header of a members list. */
export function InviteButton(props: {
  workspaceId: string | null;
  projectId?: string | null;
  canChooseRole?: boolean;
}) {
  const { t } = useAppTranslation(inviteMemberNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <>
      <Button size="sm" icon={<UserPlus />} onClick={() => setOpen(true)}>
        {t("open")}
      </Button>
      <Dialog open={open} onClose={close} title={t("title")} closeLabel={commonT("dismiss")}>
        {/* Mounted only while open, so each opening starts from an empty form. */}
        <InviteForm {...props} />
      </Dialog>
    </>
  );
}
