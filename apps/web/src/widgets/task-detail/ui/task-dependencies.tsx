import { Button, Checklist, Section, Text } from "@projectflare/ui";
import { usePermissions } from "@/entities/project";
import { useTaskClassifier } from "@/entities/task";
import { DependencyDialog } from "@/features/link-tasks";
import type { Task } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { taskDetailNs } from "../i18n";
import type { TaskFamily } from "../model/use-task-family";
import { TaskRow } from "./task-row";

/**
 * The tasks this one waits for, and the tasks waiting for it, each a section of rows like the subtasks' (with how
 * many are overdue). Without any, nothing shows: the dialog to add one opens from elsewhere (`editing`).
 */
export function TaskDependencies(props: {
  task: Task;
  family: TaskFamily;
  onOpenTask(id: string): void;
  editing: boolean;
  onEditingChange(editing: boolean): void;
}) {
  const { t } = useAppTranslation(taskDetailNs);
  const { dueState } = useTaskClassifier(props.task.project_id);
  const { canEdit } = usePermissions(props.task.project_id);
  const { waitsFor, blocks } = props.family;
  const edit = canEdit && (
    <Button variant="ghost" size="sm" onClick={() => props.onEditingChange(true)}>
      {t("edit")}
    </Button>
  );

  const group = (title: string, items: Task[], withEdit: boolean) => {
    if (!items.length) return null;
    const overdue = items.filter((item) => dueState(item) === "overdue").length;
    return (
      <Section
        ruled={true}
        title={title}
        note={
          overdue > 0 && (
            <Text size="sm" tone="danger" weight="medium">
              {t("overdueCount", { count: overdue })}
            </Text>
          )
        }
        meta={withEdit && edit}
      >
        <Checklist label={title}>
          {items.map((item) => (
            <TaskRow key={item.id} task={item} onOpenTask={props.onOpenTask} />
          ))}
        </Checklist>
      </Section>
    );
  };

  return (
    <>
      {group(t("waitsFor"), waitsFor, true)}
      {group(t("blocks"), blocks, !waitsFor.length)}
      {/* Mounted only while open: its choices are the project's whole list, read when it opens. */}
      {canEdit && props.editing && (
        <DependencyDialog
          projectId={props.task.project_id}
          open={props.editing}
          onClose={() => props.onEditingChange(false)}
        />
      )}
    </>
  );
}
