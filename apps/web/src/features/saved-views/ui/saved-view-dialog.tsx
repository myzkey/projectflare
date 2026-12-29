import { savedViewNameMaxLength } from "@projectflare/core/domain/saved-view";
import { Button, CheckboxField, Dialog, Field, Form, Inline, Input, Stack, Text } from "@projectflare/ui";
import { useState } from "react";
import { usePermissions } from "@/entities/project";
import { ApiError, type SavedView, type SavedViewLayout, type SavedViewState } from "@/shared/api";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { notify } from "@/shared/lib";
import { savedViewsNs } from "../i18n";
import { useSavedViewMutations } from "../model/saved-view-queries";

const errorKeys = [
  "view_name_required",
  "view_name_too_long",
  "view_state_invalid",
  "forbidden",
  "view_not_found",
] as const;

export function viewErrorMessage(failure: unknown): `errors.${(typeof errorKeys)[number] | "failed"}` {
  const code = failure instanceof ApiError ? failure.code : "";
  return `errors.${(errorKeys as readonly string[]).includes(code) ? (code as (typeof errorKeys)[number]) : "failed"}`;
}

/**
 * A view's name and whether the project shares it: a new one of the current query (`state`), or `view` to rename
 * or to move between one's own and the shared ones. Sharing is offered to editors only.
 */
export function SavedViewDialog(props: {
  projectId: string;
  onClose(): void;
  view?: SavedView;
  layout: SavedViewLayout;
  state: SavedViewState;
}) {
  const { t } = useAppTranslation(savedViewsNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { canEdit } = usePermissions(props.projectId);
  const { create, update } = useSavedViewMutations(props.projectId);
  const [shared, setShared] = useState(props.view ? props.view.owner_user_id === null : false);
  const busy = create.isPending || update.isPending;

  return (
    <Dialog
      open={true}
      onClose={props.onClose}
      title={props.view ? t("editTitle") : t("saveTitle")}
      closeLabel={commonT("dismiss")}
    >
      <Form
        onSubmit={(event) => {
          event.preventDefault();
          const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
          const done = {
            onSuccess: () => {
              notify.success(t("saved", { name }));
              props.onClose();
            },
            onError: (failure: unknown) => notify.error(t(viewErrorMessage(failure))),
          };
          if (props.view) update.mutate({ viewId: props.view.id, name, shared }, done);
          else create.mutate({ name, layout: props.layout, state: props.state, shared }, done);
        }}
      >
        <Stack gap="md">
          <Field label={t("name")}>
            <Input
              name="name"
              required={true}
              maxLength={savedViewNameMaxLength}
              defaultValue={props.view?.name ?? ""}
              placeholder={t("namePlaceholder")}
            />
          </Field>
          {canEdit && (
            <Stack gap="xs">
              <CheckboxField
                label={t("shareWithProject")}
                checked={shared}
                onChange={(event) => setShared(event.currentTarget.checked)}
              />
              <Text size="sm" tone="muted">
                {t("shareHint")}
              </Text>
            </Stack>
          )}
          <Inline gap="sm" justify="end">
            <Button variant="secondary" onClick={props.onClose}>
              {commonT("cancel")}
            </Button>
            <Button type="submit" disabled={busy}>
              {t("saveButton")}
            </Button>
          </Inline>
        </Stack>
      </Form>
    </Dialog>
  );
}
