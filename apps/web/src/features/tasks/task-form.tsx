import type { Messages, Task, TaskStatusDefinition } from "@projectflare/admin";
import { Button, Field, FieldRow, Form, Inline, Input, MarkdownEditor, Panel, Select, Stack } from "@projectflare/ui";
import { ArrowLeft, Pencil, Plus, Save } from "lucide-react";
import { useQueryState } from "nuqs";
import { useMemo } from "react";
import { statusLabel } from "@/shared/tasks/status-label";
import { priorities } from "@/shared/tasks/task-priorities";
import { flattenTasks, uniqueTaskValues } from "./task-tree";

/** What the form sends; the API accepts the same fields for creating and updating a task. */
export type TaskFormValues = {
  title: string;
  description: string;
  status: string;
  priority: string;
  assigneeName: string;
  categoryName: string;
  milestoneName: string;
  parentTaskId: string;
  tags: string;
  startsOn: string | null;
  dueOn: string | null;
  progress: number;
};

function readForm(form: HTMLFormElement): TaskFormValues {
  const data = new FormData(form);
  const text = (name: string) => String(data.get(name) ?? "").trim();
  return {
    title: text("title"),
    description: String(data.get("description") ?? ""),
    status: text("status"),
    priority: text("priority"),
    assigneeName: text("assigneeName"),
    categoryName: text("categoryName"),
    milestoneName: text("milestoneName"),
    parentTaskId: text("parentTaskId"),
    tags: text("tags"),
    startsOn: text("startsOn") || null,
    dueOn: text("dueOn") || null,
    progress: Math.min(100, Math.max(0, Number(text("progress")) || 0)),
  };
}

/** Ids of a task and everything under it: none of them can become its parent. */
function selfAndDescendants(task: Task | null, tasks: Task[]) {
  const ids = new Set<string>();
  if (!task) return ids;
  const visit = (id: string) => {
    ids.add(id);
    for (const child of tasks) if (child.parent_task_id === id && !ids.has(child.id)) visit(child.id);
  };
  visit(task.id);
  return ids;
}

/** The page for creating a task, or for editing one when `task` is given. */
export function TaskForm(props: {
  task: Task | null;
  tasks: Task[];
  statuses: TaskStatusDefinition[];
  onSubmit(values: TaskFormValues): Promise<void>;
  onCancel(): void;
  messages: Messages;
}) {
  const m = props.messages.overview;
  // "Add subtask" opens this page with ?parent=<task id>.
  const [parentParam] = useQueryState("parent");
  const task = props.task;
  const rows = useMemo(() => flattenTasks(props.tasks), [props.tasks]);
  const blocked = useMemo(() => selfAndDescendants(task, props.tasks), [task, props.tasks]);
  const suggestions = {
    categories: useMemo(() => uniqueTaskValues(props.tasks, "category_name"), [props.tasks]),
    assignees: useMemo(() => uniqueTaskValues(props.tasks, "assignee_name"), [props.tasks]),
    milestones: useMemo(() => uniqueTaskValues(props.tasks, "milestone_name"), [props.tasks]),
  };

  return (
    <Stack gap="md">
      <div>
        <Button variant="ghost" size="sm" icon={<ArrowLeft />} onClick={props.onCancel}>
          {m.cancel}
        </Button>
      </div>
      <Panel icon={task ? <Pencil /> : <Plus />} title={task ? m.editTask : m.newTask}>
        <Form
          key={task?.id ?? "new"}
          onSubmit={(event) => {
            event.preventDefault();
            void props.onSubmit(readForm(event.currentTarget));
          }}
        >
          <Field label={m.taskTitle}>
            <Input name="title" defaultValue={task?.title} required />
          </Field>
          <Field label={m.description}>
            <MarkdownEditor
              name="description"
              value={task?.description}
              placeholder={m.description}
              ariaLabel={m.description}
              size="md"
            />
          </Field>
          <FieldRow>
            <Field label={m.columnStatus}>
              <Select name="status" defaultValue={task?.status ?? props.statuses[0]?.id}>
                {props.statuses.map((status) => (
                  <option key={status.id} value={status.id}>
                    {statusLabel(status, props.messages)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={m.columnPriority}>
              <Select name="priority" defaultValue={task?.priority ?? "medium"}>
                {priorities.map((priority) => (
                  <option key={priority} value={priority}>
                    {props.messages.priority[priority]}
                  </option>
                ))}
              </Select>
            </Field>
          </FieldRow>
          <FieldRow>
            <Field label={m.assignee}>
              <Input name="assigneeName" list="task-assignees" defaultValue={task?.assignee_name ?? ""} />
            </Field>
            <Field label={m.category}>
              <Input name="categoryName" list="task-categories" defaultValue={task?.category_name ?? ""} />
            </Field>
          </FieldRow>
          <FieldRow>
            <Field label={m.startDate}>
              <Input name="startsOn" type="date" defaultValue={task?.starts_on?.slice(0, 10) ?? ""} />
            </Field>
            <Field label={m.columnDue}>
              <Input name="dueOn" type="date" defaultValue={task?.due_on?.slice(0, 10) ?? ""} />
            </Field>
          </FieldRow>
          <FieldRow>
            <Field label={m.milestone}>
              <Input name="milestoneName" list="task-milestones" defaultValue={task?.milestone_name ?? ""} />
            </Field>
            <Field label={m.parentTask}>
              <Select name="parentTaskId" defaultValue={task?.parent_task_id ?? parentParam ?? ""}>
                <option value="">{m.rootTask}</option>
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
            <Field label={m.tags}>
              <Input name="tags" placeholder="ui, api" defaultValue={task?.tags.join(", ") ?? ""} />
            </Field>
            <Field label={m.columnProgress}>
              <Input name="progress" type="number" min={0} max={100} step={5} defaultValue={task?.progress ?? 0} />
            </Field>
          </FieldRow>
          {(["categories", "assignees", "milestones"] as const).map((key) => (
            <datalist key={key} id={`task-${key}`}>
              {suggestions[key].map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          ))}
          <Inline justify="end" gap="sm">
            <Button variant="secondary" onClick={props.onCancel}>
              {m.cancel}
            </Button>
            <Button type="submit" icon={task ? <Save /> : <Plus />}>
              {task ? m.save : m.addTask}
            </Button>
          </Inline>
        </Form>
      </Panel>
    </Stack>
  );
}
