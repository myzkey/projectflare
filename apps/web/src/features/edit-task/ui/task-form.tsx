import {
  Button,
  EmptyState,
  Field,
  FieldRow,
  Form,
  Inline,
  Input,
  Loading,
  MarkdownEditor,
  PageColumn,
  Panel,
  Select,
  SkeletonLines,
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
import {
  changedTaskFields,
  conflictingTaskFields,
  newCategoryValue,
  readTaskForm,
  selfAndDescendants,
} from "../model/read-task-form";
import { readTaskFormValues, useTaskDraft } from "../model/use-task-draft";

/** The tags field ("a, b"): room for as many full-length tags as a task keeps, with their separators. */
const tagsInputMaxLength = taskTagLimits.count * (taskTagLimits.length + 2);

/** The selects that follow what the form starts with until one is chosen (their options may come later too). */
type ChosenFields = Partial<Pick<TaskFormValues, "status" | "priority" | "assigneeUserId" | "parentTaskId">>;

/** The page for creating a task, or for editing the one with `taskId`. Saving opens the task. */
export function TaskForm(props: { projectId: string | null; taskId: string | null }) {
  const { t, locale } = useAppTranslation(editTaskNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { tasks, isPending: tasksPending } = useTasks(props.projectId);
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
  // The list has no descriptions: the task edited (or copied) is read on its own too, and the description editor
  // starts again with it when that comes (unless something was typed in it first).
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
  // Data arriving later (the statuses, the description, a template or a task to copy) does not start the form again:
  // what was typed stays. An input not typed in follows its new default value, a select not chosen in too (below),
  // and the description editor starts again with a new description until something is typed in it.
  const formKey = `${task?.id ?? "new"}-${restored?.version ?? 0}`;
  // What this form opened with, and the version it was: an edit sends only what differs from it (the task may
  // refresh meanwhile), against that version. The description is taken in when it comes.
  const openedKey = `${formKey}-${descriptionPending ? "partial" : "whole"}`;
  const [opened, setOpened] = useState({ key: openedKey, values, version: task?.version });
  if (opened.key !== openedKey) setOpened({ key: openedKey, values, version: task?.version });
  // Typed in the description: kept, not replaced by a description that comes later.
  const [descriptionTyped, setDescriptionTyped] = useState(false);
  const [shownDescription, setShownDescription] = useState({ value: values.description, version: 0 });
  if (!descriptionTyped && shownDescription.value !== values.description)
    setShownDescription({ value: values.description, version: shownDescription.version + 1 });
  // A select shows what the form starts with until something is chosen in it: the value may come before its option
  // (the statuses, the members, the task list) or after the select (a template, a task to copy).
  const [chosen, setChosen] = useState<ChosenFields>({});
  const selected = (name: keyof ChosenFields) => chosen[name] ?? values[name];
  const choose = (name: keyof ChosenFields) => (event: { currentTarget: HTMLSelectElement }) => {
    const value = event.currentTarget.value;
    setChosen((current) => ({ ...current, [name]: value }));
  };
  const formRef = useRef<HTMLFormElement | null>(null);
  const description = useRef<string | null>(null);
  const draft = useTaskDraft({
    key: task ? `task:${task.id}` : `task:new:${props.projectId ?? ""}`,
    initial,
    updatedAt: task?.updated_at ?? null,
    ready:
      statuses.length > 0 &&
      (props.taskId ? Boolean(task) : !fromParam || Boolean(source) || !copying.isPending) &&
      !descriptionPending,
    read: () =>
      formRef.current ? readTaskFormValues(formRef.current, description.current ?? values.description) : null,
  });
  const loadValues = (next: TaskFormValues) => {
    description.current = next.description;
    typed.current = false;
    setDescriptionTyped(false);
    setChosen({});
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

  // The task edited is not known yet, or the project's tasks (the parent picker's options) are still loading: no form
  // to type into until both are, so a save cannot send a parent the picker could not show yet.
  const waiting = Boolean(props.taskId) && (editing.isPending || tasksPending);
  if (props.taskId && (!task || tasksPending)) {
    return (
      <PageColumn width="wide">
        <div>
          <Button variant="ghost" size="sm" icon={<ArrowLeft />} onClick={cancel}>
            {commonT("cancel")}
          </Button>
        </div>
        {waiting ? (
          <Loading label={commonT("loadingContent")}>
            <Panel icon={<Pencil />} title={t("editTask")}>
              <SkeletonLines count={6} />
            </Panel>
          </Loading>
        ) : (
          <EmptyState mascot={true}>{commonT("apiErrors.task_not_found")}</EmptyState>
        )}
      </PageColumn>
    );
  }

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
            const submitted = readTaskForm(event.currentTarget);
            const changed = task ? changedTaskFields(submitted, opened.values) : null;
            saveTask.mutate(
              changed
                ? {
                    taskId: task?.id ?? null,
                    values: changed,
                    // Someone else's change to a field this edit changed too is not overwritten: the server refuses
                    // it (shown as a conflict). A change to other fields only is kept, and this edit saved over it.
                    expectedVersion: opened.version,
                    mergeable: (current) =>
                      conflictingTaskFields(changed, opened.values, initialTaskValues({ task: current })).length === 0,
                  }
                : { taskId: null, values: submitted },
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
              key={shownDescription.version}
              name="description"
              value={shownDescription.value}
              placeholder={taskT("field.description")}
              ariaLabel={taskT("field.description")}
              size="md"
              onMarkdownChange={(markdown) => {
                if (!descriptionTyped) setDescriptionTyped(true);
                description.current = markdown;
                draft.changed();
              }}
            />
          </Field>
          <FieldRow>
            <Field label={taskT("field.status")}>
              <Select name="status" value={selected("status")} onChange={choose("status")}>
                {statuses.map((status) => (
                  <option key={status.id} value={status.id}>
                    {statusLabel(status)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={taskT("field.priority")}>
              <Select name="priority" value={selected("priority")} onChange={choose("priority")}>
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
              <Select name="assigneeUserId" value={selected("assigneeUserId")} onChange={choose("assigneeUserId")}>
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
              <Select name="parentTaskId" value={selected("parentTaskId")} onChange={choose("parentTaskId")}>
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
