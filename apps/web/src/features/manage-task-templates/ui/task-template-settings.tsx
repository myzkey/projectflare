import { Button, ControlRow, IconButton, Panel, Stack, Text, useDragReorder } from "@projectflare/ui";
import { ArrowDown, ArrowUp, FileStack, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { usePermissions } from "@/entities/project";
import { priorities, taskNs, useTaskTemplateMutations, useTaskTemplates } from "@/entities/task";
import type { TaskTemplate } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { notify } from "@/shared/lib";
import { manageTaskTemplatesNs } from "../i18n";
import { TaskTemplateDialog, templateErrorMessage } from "./task-template-dialog";

/**
 * The project's task templates, in the order the new task form offers them: reordered by dragging or the arrows,
 * changed in a dialog, deleted with a second press. Viewers see them without the controls.
 */
export function TaskTemplateSettings({ projectId }: { projectId: string }) {
  const { t } = useAppTranslation(manageTaskTemplatesNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { canEdit } = usePermissions(projectId);
  const { templates, isPending } = useTaskTemplates(projectId);
  const { reorder, remove } = useTaskTemplateMutations(projectId);
  const [editing, setEditing] = useState<TaskTemplate | "new" | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const fail = (failure: unknown) => notify.error(t(templateErrorMessage(failure)));
  const moveTo = (templateId: string, place: number) => {
    const ids = templates.map((template) => template.id).filter((id) => id !== templateId);
    ids.splice(place, 0, templateId);
    reorder.mutate(ids, { onError: fail });
  };
  const drag = useDragReorder(
    "task-template",
    templates.map((template) => template.id),
    moveTo,
  );
  const summary = (template: TaskTemplate) =>
    [
      template.priority &&
        t("summary.priority", { value: taskT(`priority.${template.priority as (typeof priorities)[number]}`) }),
      template.category_name && t("summary.category", { value: template.category_name }),
      template.tags.length > 0 && t("summary.tags", { value: template.tags.join(", ") }),
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <Panel icon={<FileStack />} title={t("title")}>
      <Stack gap="md">
        <Text size="sm" tone="muted">
          {t("description")}
        </Text>
        {!isPending && !templates.length && <Text tone="muted">{t("empty")}</Text>}
        {templates.length > 0 && (
          <Stack gap="sm">
            {templates.map((template, index) => (
              <ControlRow
                key={template.id}
                drag={canEdit ? drag.dragProps(template.id) : undefined}
                dropTarget={drag.isDropTarget(template.id)}
                dragLabel={t("drag", { name: template.name })}
              >
                <Stack gap="xs">
                  <Text weight="medium" truncate={true}>
                    {template.name}
                  </Text>
                  {summary(template) && (
                    <Text size="sm" tone="muted" truncate={true}>
                      {summary(template)}
                    </Text>
                  )}
                </Stack>
                {canEdit && (
                  <>
                    <IconButton
                      size="sm"
                      variant="ghost"
                      label={t("moveUp", { name: template.name })}
                      icon={<ArrowUp />}
                      disabled={index === 0}
                      onClick={() => moveTo(template.id, index - 1)}
                    />
                    <IconButton
                      size="sm"
                      variant="ghost"
                      label={t("moveDown", { name: template.name })}
                      icon={<ArrowDown />}
                      disabled={index === templates.length - 1}
                      onClick={() => moveTo(template.id, index + 1)}
                    />
                    <IconButton
                      size="sm"
                      variant="ghost"
                      label={t("edit", { name: template.name })}
                      icon={<Pencil />}
                      onClick={() => setEditing(template)}
                    />
                    <IconButton
                      size="sm"
                      label={t("remove", { name: template.name })}
                      title={confirming === template.id ? t("removeConfirm") : t("remove", { name: template.name })}
                      variant={confirming === template.id ? "danger" : "ghost"}
                      icon={<Trash2 />}
                      onBlur={() => setConfirming((current) => (current === template.id ? null : current))}
                      onClick={() => {
                        if (confirming !== template.id) return setConfirming(template.id);
                        setConfirming(null);
                        remove.mutate(template.id, { onError: fail });
                      }}
                    />
                  </>
                )}
              </ControlRow>
            ))}
          </Stack>
        )}
        {confirming && (
          <Text size="sm" tone="danger" aria-live="polite">
            {t("removeConfirm")}
          </Text>
        )}
        {canEdit ? (
          <div>
            <Button variant="secondary" icon={<Plus />} onClick={() => setEditing("new")}>
              {t("add")}
            </Button>
          </div>
        ) : (
          <Text size="sm" tone="muted">
            {t("readOnly")}
          </Text>
        )}
      </Stack>
      {editing && (
        <TaskTemplateDialog
          projectId={projectId}
          open={true}
          onClose={() => setEditing(null)}
          template={editing === "new" ? null : editing}
        />
      )}
    </Panel>
  );
}
