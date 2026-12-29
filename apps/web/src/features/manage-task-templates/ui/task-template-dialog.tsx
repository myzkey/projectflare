import { taskTemplateLimits } from "@projectflare/core/domain/task-template";
import { taskTagLimits } from "@projectflare/core/domain/task";
import { Button, Dialog, Field, FieldRow, Form, Inline, Input, MarkdownEditor, Select } from "@projectflare/ui";
import { priorities, taskNs, useCategories, useTaskTemplateMutations } from "@/entities/task";
import { ApiError, type TaskTemplate, type TaskTemplateBody } from "@/shared/api";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { notify } from "@/shared/lib";
import { manageTaskTemplatesNs } from "../i18n";

const errorKeys = [
  "template_name_required",
  "template_name_too_long",
  "template_title_too_long",
  "template_too_many_tags",
  "template_tag_too_long",
  "category_not_found",
] as const;

export function templateErrorMessage(failure: unknown): `errors.${(typeof errorKeys)[number] | "failed"}` {
  const code = failure instanceof ApiError ? failure.code : "";
  return `errors.${(errorKeys as readonly string[]).includes(code) ? (code as (typeof errorKeys)[number]) : "failed"}`;
}

/** The tags field ("a, b"): room for a template's 20 full-length tags with their separators. */
const tagsInputMaxLength = taskTemplateLimits.tags * (taskTagLimits.length + 2);

/**
 * A template's fields in a dialog: a new one (`initial` from a task, for "Save as template"), or `template` to change.
 */
export function TaskTemplateDialog(props: {
  projectId: string;
  open: boolean;
  onClose(): void;
  template?: TaskTemplate | null;
  initial?: Omit<TaskTemplateBody, "name"> & { name?: string; category_name?: string | null };
  /** The dialog's heading, when not the default for a new or an existing template. */
  heading?: string;
}) {
  const { t } = useAppTranslation(manageTaskTemplatesNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { categories } = useCategories(props.projectId);
  const { create, update } = useTaskTemplateMutations(props.projectId);
  const start = props.template ?? props.initial ?? {};
  const busy = create.isPending || update.isPending;
  const categoryId = start.category_id ?? "";
  // Its own category while the list loads (or one the list no longer has), so the select keeps it.
  const startCategoryName = "category_name" in start ? start.category_name : null;

  return (
    <Dialog
      open={props.open}
      onClose={props.onClose}
      title={props.heading ?? (props.template ? t("editTitle") : t("newTitle"))}
      closeLabel={commonT("dismiss")}
      size="lg"
    >
      <Form
        key={props.template?.id ?? "new"}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const text = (name: string) => String(data.get(name) ?? "");
          const body = {
            name: text("name").trim(),
            title: text("title"),
            description: text("description"),
            priority: text("priority") || null,
            category_id: text("categoryId") || null,
            tags: text("tags")
              .split(",")
              .map((tag) => tag.trim())
              .filter(Boolean),
          };
          const done = {
            onSuccess: () => {
              notify.success(t("saved", { name: body.name }));
              props.onClose();
            },
            onError: (failure: unknown) => notify.error(t(templateErrorMessage(failure))),
          };
          if (props.template) update.mutate({ templateId: props.template.id, ...body }, done);
          else create.mutate(body, done);
        }}
      >
        <Field label={t("name")}>
          <Input
            name="name"
            defaultValue={start.name ?? ""}
            placeholder={t("namePlaceholder")}
            required={true}
            maxLength={taskTemplateLimits.name}
          />
        </Field>
        <Field label={t("taskTitle")}>
          <Input name="title" defaultValue={start.title ?? ""} maxLength={taskTemplateLimits.title} />
        </Field>
        <Field label={t("descriptionField")}>
          <MarkdownEditor
            name="description"
            value={start.description ?? ""}
            placeholder={t("descriptionField")}
            ariaLabel={t("descriptionField")}
            size="md"
          />
        </Field>
        <FieldRow>
          <Field label={t("priority")}>
            <Select name="priority" defaultValue={start.priority ?? ""}>
              <option value="">{t("noPriority")}</option>
              {priorities.map((priority) => (
                <option key={priority} value={priority}>
                  {taskT(`priority.${priority}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("category")}>
            <Select key={`${categoryId}:${categories.length}`} name="categoryId" defaultValue={categoryId}>
              <option value="">{t("noCategory")}</option>
              {categoryId && !categories.some((category) => category.id === categoryId) && (
                <option value={categoryId}>{startCategoryName || categoryId}</option>
              )}
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </Select>
          </Field>
        </FieldRow>
        <Field label={t("tags")}>
          <Input
            name="tags"
            placeholder="bug, ui"
            maxLength={tagsInputMaxLength}
            defaultValue={(start.tags ?? []).join(", ")}
          />
        </Field>
        <Inline justify="end" gap="sm">
          <Button variant="secondary" onClick={props.onClose}>
            {commonT("cancel")}
          </Button>
          <Button type="submit" disabled={busy}>
            {t("save")}
          </Button>
        </Inline>
      </Form>
    </Dialog>
  );
}
