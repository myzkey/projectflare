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
import { useMemo, useRef, useState } from "react";
import { useEmojiSuggestions } from "@/entities/custom-emoji";
import { AssigneeOptions } from "@/entities/member";
import { useSession } from "@/entities/project";
import {
  flattenTasks,
  priorities,
  taskNs,
  uniqueTaskValues,
  useCategories,
  useSaveTask,
  useStatusLabel,
  useTasks,
  useTaskSuggestions,
} from "@/entities/task";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { formatTime } from "@/shared/lib";
import { navigate } from "@/shared/routing";
import { editTaskNs } from "../i18n";
import { initialTaskValues } from "../model/initial-values";
import { newCategoryValue, selfAndDescendants } from "../model/read-task-form";
import { saveTaskForm } from "../model/save-task-form";
import { readTaskFormValues } from "../model/task-form-fields";
import { useTaskDraft } from "../model/use-task-draft";
import { useTaskFormSource } from "../model/use-task-form-source";
import { useTaskFormState } from "../model/use-task-form-state";

/** The tags field ("a, b"): room for as many full-length tags as a task keeps, with their separators. */
const tagsInputMaxLength = taskTagLimits.count * (taskTagLimits.length + 2);

/** The page for creating a task, or for editing the one with `taskId`. Saving opens the task. */
export function TaskForm(props: { projectId: string | null; taskId: string | null }) {
  const { t, locale } = useAppTranslation(editTaskNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { tasks, isPending: tasksPending } = useTasks(props.projectId);
  const statusLabel = useStatusLabel();
  const saveTask = useSaveTask(props.projectId);
  const taskSuggestions = useTaskSuggestions(props.projectId);
  const emojiSuggestions = useEmojiSuggestions(useSession().workspace?.id ?? null);
  const source = useTaskFormSource(props, t("copySuffix"));
  const { statuses, task, templates, template } = source;
  const form = useTaskFormState(task, source.initial, source.descriptionPending);
  const { values, selected, choose, category } = form;
  const formRef = useRef<HTMLFormElement | null>(null);
  const draft = useTaskDraft({
    key: task ? `task:${task.id}` : `task:new:${props.projectId ?? ""}`,
    initial: source.initial,
    updatedAt: task?.updated_at ?? null,
    ready: source.ready,
    read: () =>
      formRef.current ? readTaskFormValues(formRef.current, form.description.current ?? values.description) : null,
  });
  const restoreDraft = () => {
    const next = draft.restore();
    if (next) form.load(next);
  };
  // Choosing a template over what was typed asks first.
  const [replacing, setReplacing] = useState<string | null>(null);
  const applyTemplate = (id: string) => {
    source.setTemplateParam(id || null);
    const chosen = templates.find((item) => item.id === id) ?? null;
    form.load(
      initialTaskValues({
        template: chosen,
        firstStatus: statuses[0]?.id,
        status: values.status,
        parentTaskId: source.parentParam,
      }),
    );
  };
  const rows = useMemo(() => flattenTasks(tasks), [tasks]);
  const blocked = useMemo(() => selfAndDescendants(task, tasks), [task, tasks]);
  const suggestions = {
    milestones: useMemo(() => uniqueTaskValues(tasks, "milestone_name"), [tasks]),
  };
  const { categories } = useCategories(props.projectId);
  const cancel = () => {
    draft.clear();
    window.history.back();
  };
  const dueError = form.dueBeforeStart ? t("dueBeforeStart") : null;

  // The task edited is not known yet, or the project's tasks (the parent picker's options) are still loading: no form
  // to type into until both are, so a save cannot send a parent the picker could not show yet.
  const waiting = Boolean(props.taskId) && (source.taskPending || tasksPending);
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
          key={form.formKey}
          ref={formRef}
          onInput={(event) => {
            // Choosing a template is not typing.
            if ((event.target as HTMLSelectElement).name === "template") return;
            form.markTyped();
            draft.changed();
          }}
          onSubmit={(event) => {
            event.preventDefault();
            if (dueError) return;
            saveTask.mutate(saveTaskForm(event.currentTarget, task, form.opened), {
              onSuccess: (saved) => {
                draft.clear();
                navigate(
                  { view: "task", projectId: props.projectId, taskId: task?.id ?? saved.id },
                  { replace: Boolean(task) },
                );
              },
            });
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
                  if (form.wasTyped()) setReplacing(id);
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
              key={form.shownDescription.version}
              name="description"
              value={form.shownDescription.value}
              placeholder={taskT("field.description")}
              ariaLabel={taskT("field.description")}
              size="md"
              suggestions={[taskSuggestions, emojiSuggestions]}
              onMarkdownChange={(markdown) => {
                form.typeDescription(markdown);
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
                  onChange={(event) => form.setCategory(event.currentTarget.value)}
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
                onChange={(event) => form.editStart(event.currentTarget.value)}
              />
            </Field>
            <Field label={taskT("field.due")} error={dueError}>
              <Input
                name="dueOn"
                type="date"
                defaultValue={values.dueOn}
                aria-invalid={dueError ? true : undefined}
                onChange={(event) => form.editDue(event.currentTarget.value)}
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
