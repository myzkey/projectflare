import { Button, Inline, Panel, Stack, Text, TextButton } from "@projectflare/ui";
import { Link2 } from "lucide-react";
import { useState } from "react";
import { useDependencies } from "@/entities/dependency";
import { usePermissions } from "@/entities/project";
import { DueDate, useTaskClassifier, useTasks } from "@/entities/task";
import { DependencyDialog } from "@/features/link-tasks";
import type { Task } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { taskDetailNs } from "../i18n";

/** The tasks this one waits for, and the tasks waiting for it. */
export function TaskDependenciesPanel(props: { task: Task; onOpenTask(id: string): void }) {
  const { t } = useAppTranslation(taskDetailNs);
  const { tasks } = useTasks(props.task.project_id);
  const { dueState } = useTaskClassifier(props.task.project_id);
  const dependencies = useDependencies(props.task.project_id);
  const { canEdit } = usePermissions(props.task.project_id);
  const [editing, setEditing] = useState(false);
  const byId = (id: string) => tasks.find((candidate) => candidate.id === id);
  const waitsFor = dependencies.filter((link) => link.task_id === props.task.id).map((link) => link.depends_on_task_id);
  const blocks = dependencies.filter((link) => link.depends_on_task_id === props.task.id).map((link) => link.task_id);

  const group = (label: string, ids: string[]) =>
    ids.length > 0 && (
      <Stack gap="xs">
        <Text size="xs" tone="muted">
          {label}
        </Text>
        {ids.map((id) => {
          const linked = byId(id);
          return (
            <Inline key={id} justify="between" gap="sm">
              <TextButton onClick={() => props.onOpenTask(id)}>{linked?.title ?? id}</TextButton>
              {linked && <DueDate value={linked.due_on} state={dueState(linked)} />}
            </Inline>
          );
        })}
      </Stack>
    );

  return (
    <Panel
      icon={<Link2 />}
      title={t("dependencies")}
      meta={String(waitsFor.length + blocks.length)}
      actions={
        canEdit && (
          <Button variant="secondary" size="sm" icon={<Link2 />} onClick={() => setEditing(true)}>
            {t("editDependencies")}
          </Button>
        )
      }
    >
      {waitsFor.length + blocks.length ? (
        <Stack gap="sm">
          {group(t("waitsFor"), waitsFor)}
          {group(t("blocks"), blocks)}
        </Stack>
      ) : (
        <Text size="sm" tone="muted">
          {t("noDependencies")}
        </Text>
      )}
      <DependencyDialog projectId={props.task.project_id} open={editing} onClose={() => setEditing(false)} />
    </Panel>
  );
}
