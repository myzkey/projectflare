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
  Toast,
} from "@projectflare/ui";
import { milestoneNameMaxLength } from "@projectflare/core/domain/milestone";
import { taskTagLimits } from "@projectflare/core/domain/task";
import { categoryNameMaxLength } from "@projectflare/core/domain/task-category";
import { ArrowLeft, Pencil, Plus, Save } from "lucide-react";
import { useQueryState } from "nuqs";
import { useMemo, useRef, useState } from "react";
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
  useTaskTemplates,
  useTasks,
  useTaskWithDescription,
} from "@/entities/task";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { formatTime } from "@/shared/lib";
import { navigate } from "@/shared/routing";
import { editTaskNs } from "../i18n";
import { initialTaskValues, type TaskFormValues } from "../model/initial-values";
import { changedTaskFields, newCategoryValue, readTaskForm, selfAndDescendants } from "../model/read-task-form";
import { readTaskFormValues, useTaskDraft } from "../model/use-task-draft";

/** The tags field ("a, b"): room for as many full-length tags as a task keeps, with their separators. */
const tagsInputMaxLength = taskTagLimits.count * (taskTagLimits.length + 2);

/** The page for creating a task, or for editing the one with `taskId`. Saving opens the task. */
export function TaskForm(props: { projectId: string | null; taskId: string | null }) {
  const { t, locale } = useAppTranslation(editTaskNs);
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
  // A project template fills a new task (?template=<id>, or chosen at the top of the form).
  const [templateParam, setTemplateParam] = useQueryState("template");
  const { templates } = useTaskTemplates(props.taskId ? null : props.projectId);
  const template = templates.find((item) => item.id === templateParam) ?? null;
  // The quick add's "Open the full form" brings the title typed there.
  const [titleParam] = useQueryState("title");
  // The list has no descriptions: the task edited (or copied) is read on its own too, and the form starts again
  // with its description when that comes.
  const editing = useTaskWithDescription(props.projectId, props.taskId);
  const copying = useTaskWithDescription(props.projectId, props.taskId ? null : fromParam);
  const task = props.taskId ? editing.task : null;
  const source = !task && fromParam ? copying.task : null;
  const descriptionPending = task ? editing.descriptionPending : source ? copying.descriptionPending : false;
  const initial = initialTaskValues({
    task,
    source,
    firstStatus: statuses[0]?.id,
    status: statuses.some((status) => status.id === statusParam) ? statusParam : null,
    parentTaskId: parentParam,
    title: titleParam,
    template,
    copySuffix: t("copySuffix"),
  });
  // Unsaved input is kept as a draft and offered back on the next visit; restoring it starts the form again.
  const [restored, setRestored] = useState<{ values: TaskFormValues; version: number } | null>(null);
  const values = restored?.values ?? initial;
  const formKey = `${task?.id ?? source?.id ?? "new"}-${descriptionPending ? "partial" : "whole"}-${template?.id ?? ""}-${statuses.length}-${restored?.version ?? 0}`;
  // What this form opened with: an edit sends only what differs from it (the task may refresh meanwhile).
  const [opened, setOpened] = useState({ key: formKey, values });
  if (opened.key !== formKey) setOpened({ key: formKey, values });
  const formRef = useRef<HTMLFormElement | null>(null);
  const description = useRef<string | null>(null);
  const draft = useTaskDraft({
    key: task ? `task:${task.id}` : `task:new:${props.projectId ?? ""}`,
    initial,
    updatedAt: task?.updated_at ?? null,
    ready: statuses.length > 0 && (!props.taskId || Boolean(task)) && !descriptionPending,
    read: () =>
      formRef.current ? readTaskFormValues(formRef.current, description.current ?? values.description) : null,
  });
  const loadValues = (next: TaskFormValues) => {
    description.current = next.description;
    typed.current = false;
    setCategory(null);
    setEdited({});
    setRestored((current) => ({ values: next, version: (current?.version ?? 0) + 1 }));
  };
  const restoreDraft = () => {
    const next = draft.restore();
    if (next) loadValues(next);
  };
  // Choosing a template over what was typed asks first.
  const typed = useRef(false);
  const [replacing, setReplacing] = useState<string | null>(null);
  const applyTemplate = (id: string) => {
    void setTemplateParam(id || null);
    const chosen = templates.find((item) => item.id === id) ?? null;
    loadValues(
      initialTaskValues({
        template: chosen,
        firstStatus: statuses[0]?.id,
        status: values.status,
        parentTaskId: parentParam,
      }),
    );
  };
  const rows = useMemo(() => flattenTasks(tasks), [tasks]);
  const blocked = useMemo(() => selfAndDescendants(task, tasks), [task, tasks]);
  const suggestions = {
    milestones: useMemo(() => uniqueTaskValues(tasks, "milestone_name"), [tasks]),
  };
  const { categories } = useCategories(props.projectId);
  // The task's own category until another is chosen (the task may arrive after the form).
  const [chosenCategory, setCategory] = useState<string | null>(null);
  const category = chosenCategory ?? values.categoryName;
  const cancel = () => {
    draft.clear();
    window.history.back();
  };
  // Start and due are checked together: a due date before the start is shown on the due field and not sent.
  const [edited, setEdited] = useState<{ start?: string; due?: string }>({});
  const start = edited.start ?? values.startsOn;
  const due = edited.due ?? values.dueOn;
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
          key={formKey}
          ref={formRef}
          onInput={(event) => {
            // Choosing a template is not typing.
            if ((event.target as HTMLSelectElement).name === "template") return;
            typed.current = true;
            draft.changed();
          }}
          onSubmit={(event) => {
            event.preventDefault();
            if (dueError) return;
            saveTask.mutate(
              {
                taskId: task?.id ?? null,
                values: task
                  ? changedTaskFields(readTaskForm(event.currentTarget), opened.values)
                  : readTaskForm(event.currentTarget),
              },
              {
                onSuccess: (saved) => {
                  draft.clear();
                  navigate(
                    { view: "task", projectId: props.projectId, taskId: task?.id ?? saved.id },
                    { replace: Boolean(task) },
                  );
                },
              },
            );
          }}
        >
          {draft.recovery && (
            <Toast
              tone="warning"
              actions={
                <>
                  <Button size="sm" variant="secondary" onClick={restoreDraft}>
                    {t("restoreDraft")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={draft.clear}>
                    {t("discardDraft")}
                  </Button>
                </>
              }
            >
              {t(draft.recovery.conflict ? "draftFoundConflict" : "draftFound", {
                date: formatTime(new Date(draft.recovery.draft.updatedAt).toISOString(), locale),
              })}
            </Toast>
          )}
          {!task && templates.length > 0 && (
            <Field label={t("template")}>
              <Select
                name="template"
                value={template?.id ?? ""}
                onChange={(event) => {
                  const id = event.currentTarget.value;
                  if (typed.current) setReplacing(id);
                  else applyTemplate(id);
                }}
              >
                <option value="">{t("noTemplate")}</option>
                {templates.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {replacing !== null && (
            <Toast
              tone="warning"
              actions={
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      applyTemplate(replacing);
                      setReplacing(null);
                    }}
                  >
                    {t("replace")}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setReplacing(null)}>
                    {commonT("cancel")}
                  </Button>
                </>
              }
            >
              {t("replaceWithTemplate")}
            </Toast>
          )}
          <Field label={t("taskTitle")}>
            <Input name="title" defaultValue={values.title} required />
          </Field>
          <Field label={taskT("field.description")}>
            <MarkdownEditor
              name="description"
              value={values.description}
              placeholder={taskT("field.description")}
              ariaLabel={taskT("field.description")}
              size="md"
              onMarkdownChange={(markdown) => {
                description.current = markdown;
                draft.changed();
              }}
            />
          </Field>
          <FieldRow>
            <Field label={taskT("field.status")}>
              <Select name="status" defaultValue={values.status || undefined}>
                {statuses.map((status) => (
                  <option key={status.id} value={status.id}>
                    {statusLabel(status)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={taskT("field.priority")}>
              <Select name="priority" defaultValue={values.priority}>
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
              <Select name="assigneeUserId" defaultValue={values.assigneeUserId}>
                <AssigneeOptions
                  projectId={props.projectId}
                  current={values.assigneeUserId ? { id: values.assigneeUserId, name: values.assigneeName } : null}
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
                    maxLength={categoryNameMaxLength}
                    defaultValue={values.newCategoryName}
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
                defaultValue={values.startsOn}
                onChange={(event) => setEdited({ ...edited, start: event.currentTarget.value })}
              />
            </Field>
            <Field label={taskT("field.due")} error={dueError}>
              <Input
                name="dueOn"
                type="date"
                defaultValue={values.dueOn}
                aria-invalid={dueError ? true : undefined}
                onChange={(event) => setEdited({ ...edited, due: event.currentTarget.value })}
              />
            </Field>
          </FieldRow>
          <FieldRow>
            <Field label={taskT("field.milestone")}>
              <Input
                name="milestoneName"
                list="task-milestones"
                maxLength={milestoneNameMaxLength}
                defaultValue={values.milestoneName}
              />
            </Field>
            <Field label={taskT("field.parent")}>
              <Select name="parentTaskId" defaultValue={values.parentTaskId}>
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
              <Input name="tags" placeholder="ui, api" maxLength={tagsInputMaxLength} defaultValue={values.tags} />
            </Field>
            <Field label={taskT("field.progress")}>
              <Input name="progress" type="number" min={0} max={100} step={5} defaultValue={values.progress} />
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
