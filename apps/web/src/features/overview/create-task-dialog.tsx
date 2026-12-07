import type { Messages, Task } from "@projectflare/admin";
import { Button, Dialog, FieldRow, Form, Input, MarkdownEditor, Select } from "@projectflare/ui";
import { Plus } from "lucide-react";
import { type FormEvent, useMemo } from "react";
import { priorities } from "@/shared/tasks/task-priorities";
import { flattenTasks, uniqueTaskValues } from "./task-tree";

export function CreateTaskDialog(props: {
  open: boolean;
  onClose(): void;
  tasks: Task[];
  onCreateTask(event: FormEvent<HTMLFormElement>): Promise<boolean>;
  messages: Messages;
}) {
  const visibleTasks = useMemo(() => flattenTasks(props.tasks), [props.tasks]);
  const categoryNames = useMemo(() => uniqueTaskValues(props.tasks, "category_name"), [props.tasks]);
  const milestoneNames = useMemo(() => uniqueTaskValues(props.tasks, "milestone_name"), [props.tasks]);
  const assigneeNames = useMemo(() => uniqueTaskValues(props.tasks, "assignee_name"), [props.tasks]);

  return (
    <Dialog
      open={props.open}
      onClose={props.onClose}
      title={props.messages.overview.newTask}
      closeLabel={props.messages.dismiss}
      size="lg"
    >
      <Form
        onSubmit={async (event) => {
          if (await props.onCreateTask(event)) props.onClose();
        }}
      >
        <Input name="title" placeholder={props.messages.overview.taskTitle} required />
        <MarkdownEditor
          name="description"
          placeholder={props.messages.overview.description}
          ariaLabel={props.messages.overview.description}
          size="md"
        />
        <FieldRow>
          <Input name="categoryName" list="task-categories" placeholder={props.messages.overview.category} />
          <Input name="assigneeName" list="task-assignees" placeholder={props.messages.overview.assignee} />
        </FieldRow>
        <datalist id="task-categories">
          {categoryNames.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <datalist id="task-assignees">
          {assigneeNames.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <FieldRow>
          <Select name="parentTaskId" aria-label={props.messages.overview.parentTask} defaultValue="">
            <option value="">{props.messages.overview.rootTask}</option>
            {visibleTasks
              .filter(({ depth }) => depth < 2)
              .map(({ task, depth }) => (
                <option key={task.id} value={task.id}>
                  {"- ".repeat(depth)}
                  {task.title}
                </option>
              ))}
          </Select>
          <Input name="tags" placeholder={props.messages.overview.tags} />
        </FieldRow>
        <FieldRow>
          <Input name="milestoneName" list="task-milestones" placeholder={props.messages.overview.milestone} />
          <Input name="milestoneDueOn" type="date" aria-label={props.messages.overview.milestoneDue} />
        </FieldRow>
        <datalist id="task-milestones">
          {milestoneNames.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <FieldRow>
          <Select name="priority" defaultValue="medium">
            {priorities.map((priority) => (
              <option key={priority} value={priority}>
                {props.messages.priority[priority]}
              </option>
            ))}
          </Select>
          <Input name="dueDate" type="date" />
        </FieldRow>
        <Button type="submit" icon={<Plus />} fullWidth={true}>
          {props.messages.overview.addTask}
        </Button>
      </Form>
    </Dialog>
  );
}
