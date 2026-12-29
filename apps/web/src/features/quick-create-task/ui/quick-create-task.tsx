import { taskTextLimits } from "@projectflare/core/domain/task-input";
import {
  Button,
  CheckboxField,
  Dialog,
  Disclosure,
  Field,
  FieldRow,
  Form,
  Inline,
  Input,
  Select,
  Stack,
  Text,
} from "@projectflare/ui";
import { useEffect, useRef, useState } from "react";
import { AssigneeOptions } from "@/entities/member";
import { hasProjectRole, useProjects } from "@/entities/project";
import { taskNs, useSaveTask, useTaskStatuses } from "@/entities/task";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { isPageShortcut, notify, usePersonalSetting } from "@/shared/lib";
import { navigate } from "@/shared/routing";
import { quickCreateTaskNs } from "../i18n";

/** C, from anywhere but a field, a menu or a dialog: opens the quick add. */
export function useQuickCreateShortcut(open: () => void) {
  const current = useRef(open);
  useEffect(() => {
    current.current = open;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "c" || !isPageShortcut(event)) return;
      event.preventDefault();
      current.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
}

/**
 * A task from anywhere with a title alone (C, or ⌘K's New task): in the current project, else the one used last
 * here, among those one can add tasks to. "Add another" keeps it open for the next title; the full form takes the
 * input along.
 */
export function QuickCreateTask(props: { open: boolean; onClose(): void; projectId: string | null }) {
  const { t } = useAppTranslation(quickCreateTaskNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { projects } = useProjects();
  const editable = projects.filter((project) => hasProjectRole(project.my_role ?? null, "editor"));
  const [lastProject, setLastProject] = usePersonalSetting("projectflare.quickCreate.project", (value) =>
    typeof value === "string" ? value : null,
  );
  const fallback = [props.projectId, lastProject].find((id) => editable.some((project) => project.id === id));
  const [chosen, setChosen] = useState<string | null>(null);
  const projectId = chosen ?? fallback ?? editable[0]?.id ?? null;
  const statuses = useTaskStatuses(projectId);
  const saveTask = useSaveTask(projectId);
  const [keepOpen, setKeepOpen] = useState(false);
  const [title, setTitle] = useState("");
  const close = () => {
    setTitle("");
    setChosen(null);
    props.onClose();
  };

  return (
    <Dialog open={props.open} onClose={close} title={t("title")} closeLabel={commonT("dismiss")}>
      {projectId ? (
        <Form
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const text = (name: string) => String(data.get(name) ?? "").trim();
            if (!title.trim()) return;
            saveTask.mutate(
              {
                taskId: null,
                values: {
                  title: title.trim(),
                  status: statuses[0]?.id ?? "",
                  assigneeUserId: text("assigneeUserId") || null,
                  dueOn: text("dueOn") || null,
                },
              },
              {
                onSuccess: (saved) => {
                  setLastProject(projectId);
                  notify.success(t("created", { key: saved.task_key ?? saved.title }));
                  setTitle("");
                  if (!keepOpen) close();
                },
                onError: notify.error,
              },
            );
          }}
        >
          <Field label={t("taskTitle")}>
            <Input
              name="title"
              value={title}
              onChange={(event) => setTitle(event.currentTarget.value)}
              required={true}
              maxLength={taskTextLimits.title}
            />
          </Field>
          <Field label={t("project")}>
            <Select name="projectId" value={projectId} onChange={(event) => setChosen(event.currentTarget.value)}>
              {editable.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </Select>
          </Field>
          <Disclosure summary={t("details")}>
            <FieldRow>
              <Field label={taskT("field.assignee")}>
                <Select key={projectId} name="assigneeUserId" defaultValue="">
                  <AssigneeOptions projectId={projectId} />
                </Select>
              </Field>
              <Field label={taskT("field.due")}>
                <Input name="dueOn" type="date" />
              </Field>
            </FieldRow>
          </Disclosure>
          <Stack gap="sm">
            <CheckboxField
              label={t("keepOpen")}
              checked={keepOpen}
              onChange={(event) => setKeepOpen(event.currentTarget.checked)}
            />
            <Inline justify="between" gap="sm">
              <Button
                variant="ghost"
                onClick={() => {
                  const search = title.trim() ? `?title=${encodeURIComponent(title.trim())}` : "";
                  close();
                  navigate({ view: "newTask", projectId, taskId: null }, { search });
                }}
              >
                {t("openForm")}
              </Button>
              <Button type="submit" disabled={saveTask.isPending || !title.trim()}>
                {t("create")}
              </Button>
            </Inline>
          </Stack>
        </Form>
      ) : (
        <Text tone="muted">{t("noProject")}</Text>
      )}
    </Dialog>
  );
}
