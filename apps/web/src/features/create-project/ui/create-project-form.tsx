import {
  Badge,
  Button,
  EmptyState,
  Field,
  FieldRow,
  Form,
  Inline,
  Input,
  Panel,
  PersonList,
  PersonRow,
  Select,
  Stack,
  Text,
} from "@projectflare/ui";
import { FolderPlus, Plus, Users } from "lucide-react";
import { useState } from "react";
import { memberNs, projectRoles, useWorkspaceMembers } from "@/entities/member";
import { isWorkspaceAdmin, projectNs, useCreateProject, useSession } from "@/entities/project";
import { ApiError } from "@/shared/api";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { notify } from "@/shared/lib";
import { navigate } from "@/shared/routing";
import { projectSlugPattern, suggestProjectSlug } from "../model/project-slug";

const memberField = "member:";

/**
 * Creates a project: its name, its URL, its schedule and who is in it. The creator becomes its admin;
 * the organization's owners and admins are admins of every project anyway.
 */
export function CreateProjectForm(props: { onCancel(): void }) {
  const { t } = useAppTranslation(projectNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { t: memberT } = useAppTranslation(memberNs);
  const { me, workspace } = useSession();
  const { members } = useWorkspaceMembers(workspace?.id ?? null);
  const createProject = useCreateProject();
  const [name, setName] = useState("");
  // The URL follows the name until it is edited.
  const [slug, setSlug] = useState<string | null>(null);
  const shownSlug = slug ?? suggestProjectSlug(name);
  const others = members.filter((member) => member.user_id !== me?.id);

  return (
    <Form
      aria-label={t("new")}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const chosen = [...data.entries()].flatMap(([key, role]) =>
          key.startsWith(memberField) && role ? [{ userId: key.slice(memberField.length), role }] : [],
        );
        createProject.mutate(
          {
            name: data.get("name"),
            slug: data.get("slug"),
            description: data.get("description"),
            startsOn: data.get("startsOn") || null,
            dueOn: data.get("dueOn") || null,
            members: chosen,
          },
          {
            onSuccess: (project) => {
              notify.success(t("created", { name: project.name }));
              navigate({ view: "overview", projectId: project.id, taskId: null });
            },
            onError: (error) => {
              const code = error instanceof ApiError ? error.code : null;
              notify.error(code === "slug_taken" ? t("slugTaken") : code === "invalid_slug" ? t("slugRule") : error);
            },
          },
        );
      }}
    >
      <Stack gap="md">
        <Panel icon={<FolderPlus />} title={t("details")}>
          <Field label={t("name")}>
            <Input name="name" required={true} value={name} onChange={(event) => setName(event.currentTarget.value)} />
          </Field>
          <Stack gap="xs">
            <Field label={t("slug")}>
              <Input
                name="slug"
                required={true}
                pattern={projectSlugPattern}
                title={t("slugRule")}
                maxLength={50}
                autoCapitalize="off"
                spellCheck={false}
                value={shownSlug}
                onChange={(event) => setSlug(event.currentTarget.value.toLowerCase())}
              />
            </Field>
            <Text size="sm" tone="subtle">
              {t("slugHelp", { path: `/projects/${shownSlug || "…"}` })}
            </Text>
          </Stack>
          <Field label={t("description")}>
            <Input name="description" />
          </Field>
          <FieldRow>
            <Field label={t("startsOn")}>
              <Input name="startsOn" type="date" />
            </Field>
            <Field label={t("dueOn")}>
              <Input name="dueOn" type="date" />
            </Field>
          </FieldRow>
        </Panel>

        <Panel icon={<Users />} title={t("members")}>
          <Text size="sm" tone="subtle">
            {t("membersHelp")}
          </Text>
          {others.length === 0 ? (
            <EmptyState>{t("noOneElse")}</EmptyState>
          ) : (
            <PersonList label={t("members")}>
              {others.map((member) => {
                const label = member.name || member.email;
                // Organization owners and admins are admins of every project: nothing to choose.
                const admin = isWorkspaceAdmin(member.role);
                return (
                  <PersonRow
                    key={member.user_id}
                    name={label}
                    detail={member.email}
                    badges={
                      admin && (
                        <Badge tone="brand">
                          {t("workspaceRole", { role: memberT(`workspaceRole.${member.role}`) })}
                        </Badge>
                      )
                    }
                    actions={
                      admin ? (
                        <Text size="sm" tone="subtle">
                          {t("adminEverywhere")}
                        </Text>
                      ) : (
                        <Select
                          name={`${memberField}${member.user_id}`}
                          aria-label={`${memberT("projectRoleLabel")}: ${label}`}
                          defaultValue=""
                        >
                          <option value="">{t("notAdded")}</option>
                          {projectRoles.map((role) => (
                            <option key={role} value={role}>
                              {memberT(`projectRole.${role}`)}
                            </option>
                          ))}
                        </Select>
                      )
                    }
                  />
                );
              })}
            </PersonList>
          )}
        </Panel>

        <Inline justify="end">
          <Button variant="secondary" onClick={props.onCancel}>
            {commonT("cancel")}
          </Button>
          <Button type="submit" icon={<Plus />} disabled={createProject.isPending}>
            {t("create")}
          </Button>
        </Inline>
      </Stack>
    </Form>
  );
}
