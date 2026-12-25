import {
  Button,
  Field,
  FieldRow,
  Form,
  Inline,
  Input,
  MarkdownEditor,
  PageColumn,
  Panel,
  Select,
  Stack,
} from "@projectflare/ui";
import { ArrowLeft, Pencil, Plus, Save } from "lucide-react";
import { useQueryState } from "nuqs";
import { useMemo, useState } from "react";
import { AssigneeOptions } from "@/entities/member";
import {
  flattenTasks,
  priorities,
  taskNs,
  uniqueTaskValues,
  useCategories,
  useSaveTask,
  useStatusLabel,
  useTaskStatuses,
  useTasks,
} from "@/entities/task";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { navigate } from "@/shared/routing";
import { editTaskNs } from "../i18n";
import { initialTaskValues } from "../model/initial-values";
import { newCategoryValue, readTaskForm, selfAndDescendants } from "../model/read-task-form";

/** The page for creating a task, or for editing the one with `taskId`. Saving opens the task. */
export function TaskForm(props: { projectId: string | null; taskId: string | null }) {
  const { t } = useAppTranslation(editTaskNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { tasks } = useTasks(props.projectId);
  const statuses = useTaskStatuses(props.projectId);
  const statusLabel = useStatusLabel();
  const saveTask = useSaveTask(props.projectId);
  // "Add subtask" opens this page with ?parent=<task id>.
  const [parentParam] = useQueryState("parent");
  // "Add task" on a board column opens it with ?status=<status id>.
  const [statusParam] = useQueryState("status");
  // "Duplicate" opens it with ?from=<task id>: a new task that starts as a copy of that one.
  const [fromParam] = useQueryState("from");
  const task = props.taskId ? (tasks.find((candidate) => candidate.id === props.taskId) ?? null) : null;
  const source = !task && fromParam ? (tasks.find((candidate) => candidate.id === fromParam) ?? null) : null;
  const initial = initialTaskValues({
    task,
    source,
    firstStatus: statuses[0]?.id,
    status: statuses.some((status) => status.id === statusParam) ? statusParam : null,
    parentTaskId: parentParam,
    copySuffix: t("copySuffix"),
  });
  const rows = useMemo(() => flattenTasks(tasks), [tasks]);
  const blocked = useMemo(() => selfAndDescendants(task, tasks), [task, tasks]);
  const suggestions = {
    milestones: useMemo(() => uniqueTaskValues(tasks, "milestone_name"), [tasks]),
  };
  const { categories } = useCategories(props.projectId);
  // The task's own category until another is chosen (the task may arrive after the form).
  const [chosenCategory, setCategory] = useState<string | null>(null);
  const category = chosenCategory ?? initial.categoryName;
  const cancel = () => window.history.back();
  // Start and due are checked together: a due date before the start is shown on the due field and not sent.
  const [edited, setEdited] = useState<{ start?: string; due?: string }>({});
  const start = edited.start ?? initial.startsOn;
  const due = edited.due ?? initial.dueOn;
  const dueError = start && due && due < start ? t("dueBeforeStart") : null;

  return (
    // The whole width, like the task list and the task's own page it comes from.
    <PageColumn width="wide">
      <div>
        <Button variant="ghost" size="sm" icon={<ArrowLeft />} onClick={cancel}>
          {commonT("cancel")}
        </Button>
      </div>
      <Panel icon={task ? <Pencil /> : <Plus />} title={task ? t("editTask") : t("newTask")}>
        <Form
          key={`${task?.id ?? source?.id ?? "new"}-${statuses.length}`}
          onSubmit={(event) => {
            event.preventDefault();
            if (dueError) return;
            saveTask.mutate(
              { taskId: task?.id ?? null, values: readTaskForm(event.currentTarget) },
              {
                onSuccess: (saved) =>
                  navigate(
                    { view: "task", projectId: props.projectId, taskId: task?.id ?? saved.id },
                    { replace: Boolean(task) },
                  ),
              },
            );
          }}
        >
          <Field label={t("taskTitle")}>
            <Input name="title" defaultValue={initial.title} required />
          </Field>
          <Field label={taskT("field.description")}>
            <MarkdownEditor
              name="description"
              value={initial.description}
              placeholder={taskT("field.description")}
              ariaLabel={taskT("field.description")}
              size="md"
            />
          </Field>
          <FieldRow>
            <Field label={taskT("field.status")}>
              <Select name="status" defaultValue={initial.status || undefined}>
                {statuses.map((status) => (
                  <option key={status.id} value={status.id}>
                    {statusLabel(status)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={taskT("field.priority")}>
              <Select name="priority" defaultValue={initial.priority}>
                {priorities.map((priority) => (
                  <option key={priority} value={priority}>
                    {taskT(`priority.${priority}`)}
                  </option>
                ))}
              </Select>
            </Field>
          </FieldRow>
          <FieldRow>
            <Field label={taskT("field.assignee")}>
              <Select name="assigneeUserId" defaultValue={initial.assigneeUserId}>
                <AssigneeOptions
                  projectId={props.projectId}
                  current={initial.assigneeUserId ? { id: initial.assigneeUserId, name: initial.assigneeName } : null}
                />
              </Select>
            </Field>
            <Field label={taskT("field.category")}>
              <Stack gap="xs">
                <Select
                  name="categoryName"
                  value={category}
                  onChange={(event) => setCategory(event.currentTarget.value)}
                >
                  <option value="">{taskT("noCategory")}</option>
                  {/* Its own category while the list loads, or one the list no longer has. */}
                  {category && category !== newCategoryValue && !categories.some((item) => item.name === category) && (
                    <option value={category}>{category}</option>
                  )}
                  {categories.map((item) => (
                    <option key={item.id} value={item.name}>
                      {item.name}
                    </option>
                  ))}
                  <option value={newCategoryValue}>{taskT("newCategory")}</option>
                </Select>
                {category === newCategoryValue && (
                  <Input
                    name="newCategoryName"
                    aria-label={taskT("newCategoryName")}
                    placeholder={taskT("newCategoryName")}
                    required={true}
                    maxLength={60}
                  />
                )}
              </Stack>
            </Field>
          </FieldRow>
          <FieldRow>
            <Field label={taskT("field.start")}>
              <Input
                name="startsOn"
                type="date"
                defaultValue={initial.startsOn}
                onChange={(event) => setEdited({ ...edited, start: event.currentTarget.value })}
              />
            </Field>
            <Field label={taskT("field.due")} error={dueError}>
              <Input
                name="dueOn"
                type="date"
                defaultValue={initial.dueOn}
                aria-invalid={dueError ? true : undefined}
                onChange={(event) => setEdited({ ...edited, due: event.currentTarget.value })}
              />
            </Field>
          </FieldRow>
          <FieldRow>
            <Field label={taskT("field.milestone")}>
              <Input name="milestoneName" list="task-milestones" defaultValue={initial.milestoneName} />
            </Field>
            <Field label={taskT("field.parent")}>
              <Select name="parentTaskId" defaultValue={initial.parentTaskId}>
                <option value="">{taskT("noParent")}</option>
                {rows
                  .filter(({ task: candidate, depth }) => depth < 2 && !blocked.has(candidate.id))
                  .map(({ task: candidate, depth }) => (
                    <option key={candidate.id} value={candidate.id}>
                      {"- ".repeat(depth)}
                      {candidate.title}
                    </option>
                  ))}
              </Select>
            </Field>
          </FieldRow>
          <FieldRow>
            <Field label={taskT("field.tags")}>
              <Input name="tags" placeholder="ui, api" defaultValue={initial.tags} />
            </Field>
            <Field label={taskT("field.progress")}>
              <Input name="progress" type="number" min={0} max={100} step={5} defaultValue={initial.progress} />
            </Field>
          </FieldRow>
          {(["milestones"] as const).map((key) => (
            <datalist key={key} id={`task-${key}`}>
              {suggestions[key].map((name) => (
                // A suggestion for the input; the browser shows its value.
                // oxlint-disable-next-line jsx-a11y/control-has-associated-label
                <option key={name} value={name} />
              ))}
            </datalist>
          ))}
          <Inline justify="end" gap="sm">
            <Button variant="secondary" onClick={cancel}>
              {commonT("cancel")}
            </Button>
            <Button type="submit" icon={task ? <Save /> : <Plus />} disabled={saveTask.isPending}>
              {task ? commonT("save") : t("create")}
            </Button>
          </Inline>
        </Form>
      </Panel>
    </PageColumn>
  );
}
