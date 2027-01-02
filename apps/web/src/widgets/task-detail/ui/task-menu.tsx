import { taskTemplateLimits } from "@projectflare/core/domain/task-template";
import { ActionMenu } from "@projectflare/ui";
import { Copy, CopyPlus, FileStack, Link2, Maximize2, Pencil } from "lucide-react";
import { useState } from "react";
import { manageTaskTemplatesNs, TaskTemplateDialog } from "@/features/manage-task-templates";
import type { Task } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { useCopyText } from "@/shared/lib";
import { navigate } from "@/shared/routing";
import { taskDetailNs } from "../i18n";
import { taskLink } from "../model/task-link";

/** ⋯: edit (E), copy the link, copy the key; with `openPage`, opening the page first on phones. */
export function TaskMenu(props: { task: Task; canEdit: boolean; onEdit(): void; onOpenPage?(): void }) {
  const { t } = useAppTranslation(taskDetailNs);
  const { t: templateT } = useAppTranslation(manageTaskTemplatesNs);
  const copyText = useCopyText();
  const { task } = props;
  const key = task.task_key;
  const [savingTemplate, setSavingTemplate] = useState(false);
  return (
    <>
      {savingTemplate && (
        <TaskTemplateDialog
          projectId={task.project_id}
          open={true}
          onClose={() => setSavingTemplate(false)}
          heading={templateT("fromTaskTitle")}
          initial={{
            name: task.title.slice(0, taskTemplateLimits.name),
            title: task.title,
            description: task.description ?? "",
            priority: task.priority,
            category_id: task.category_id,
            category_name: task.category_name,
            tags: task.tags,
          }}
        />
      )}
      <ActionMenu
        label={t("moreActions")}
        items={[
          ...(props.onOpenPage
            ? [{ label: t("openPage"), icon: <Maximize2 />, onSelect: props.onOpenPage, phoneOnly: true }]
            : []),
          ...(props.canEdit
            ? [
                { label: t("edit"), icon: <Pencil />, shortcut: "E", onSelect: props.onEdit },
                {
                  label: t("duplicate"),
                  icon: <CopyPlus />,
                  onSelect: () =>
                    navigate(
                      { view: "newTask", projectId: task.project_id, taskId: null },
                      { search: `?from=${encodeURIComponent(task.id)}` },
                    ),
                },
                { label: templateT("fromTaskTitle"), icon: <FileStack />, onSelect: () => setSavingTemplate(true) },
              ]
            : []),
          { label: t("copyLink"), icon: <Link2 />, onSelect: () => copyText(taskLink(task), t("linkCopied")) },
          ...(key
            ? [{ label: t("copyKey", { key }), icon: <Copy />, onSelect: () => copyText(key, t("keyCopied", { key })) }]
            : []),
        ]}
      />
    </>
  );
}
