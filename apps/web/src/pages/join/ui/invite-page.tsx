import { Brand, Button, FocusScreen, LoadingScreen, Text } from "@projectflare/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { memberNs, useMemberErrorMessage } from "@/entities/member";
import { api } from "@/shared/api";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { navigate } from "@/shared/routing";
import { joinNs } from "../i18n";

/** /invite/:token — shows who invited the user where, and joins on accept. */
export function InvitePage({ token, email }: { token: string; email: string | null }) {
  const { t } = useAppTranslation(joinNs);
  const { t: memberT } = useAppTranslation(memberNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const errorMessage = useMemberErrorMessage();
  const queryClient = useQueryClient();
  const preview = useQuery({ queryKey: ["invite", token], queryFn: () => api.invitationPreview(token), retry: false });
  const accept = useMutation({
    mutationFn: () => api.acceptInvitation(token),
    meta: { handlesError: true },
    onSuccess: async (joined) => {
      // The user's organizations and projects changed: load them again before opening the project.
      await queryClient.resetQueries();
      navigate({ view: joined.project_id ? "overview" : "projects", projectId: joined.project_id, taskId: null });
    },
  });

  if (preview.isPending) return <LoadingScreen label={commonT("loading")} />;
  const brand = <Brand name="ProjectFlare" />;
  const invitation = preview.data;
  if (!invitation) {
    return (
      <FocusScreen brand={brand} title={t("invalid")}>
        <Text tone="muted">{t("invalidHelp")}</Text>
      </FocusScreen>
    );
  }

  const mismatch = email !== null && email.toLowerCase() !== invitation.email;
  const open = async () => {
    await queryClient.resetQueries();
    navigate({
      view: invitation.project_id ? "overview" : "projects",
      projectId: invitation.project_id ?? null,
      taskId: null,
    });
  };
  return (
    <FocusScreen brand={brand} title={t("inviteTitle", { workspace: invitation.workspace_name ?? "ProjectFlare" })}>
      {invitation.invited_by_name && <Text>{t("invitedBy", { name: invitation.invited_by_name })}</Text>}
      <Text>{t("details", { email: invitation.email, role: memberT(`workspaceRole.${invitation.role}`) })}</Text>
      {invitation.project_name && invitation.project_role && (
        <Text>
          {t("project", { name: invitation.project_name, role: memberT(`projectRole.${invitation.project_role}`) })}
        </Text>
      )}
      {invitation.joined ? (
        <>
          <Text tone="success">{t("joined")}</Text>
          <div>
            <Button onClick={() => void open()}>{t("open")}</Button>
          </div>
        </>
      ) : mismatch ? (
        <Text tone="danger">{t("mismatch", { email: invitation.email })}</Text>
      ) : (
        <div>
          <Button onClick={() => accept.mutate()} disabled={accept.isPending}>
            {accept.isPending ? t("accepting") : t("accept")}
          </Button>
        </div>
      )}
      {accept.error && <Text tone="danger">{errorMessage(accept.error)}</Text>}
      {email && (
        <Text size="xs" tone="subtle">
          {t("signedInAs", { email })}
        </Text>
      )}
    </FocusScreen>
  );
}
