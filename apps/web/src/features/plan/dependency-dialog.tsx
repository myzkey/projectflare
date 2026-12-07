import type { Messages, Task, TaskDependency } from "@projectflare/admin";
import { Button, Dialog, Divider, EmptyState, Field, Form, Relation, Select, Stack, Text } from "@projectflare/ui";
import { Link2 } from "lucide-react";
import type { FormEvent } from "react";

export function DependencyDialog(props: {
  open: boolean;
  onClose(): void;
  tasks: Task[];
  dependencies: TaskDependency[];
  onCreateDependency(event: FormEvent<HTMLFormElement>): Promise<void>;
  messages: Messages;
}) {
  const m = props.messages.plan;
  const options = props.tasks.map((task) => (
    <option key={task.id} value={task.id}>
      {task.title}
    </option>
  ));

  return (
    <Dialog open={props.open} onClose={props.onClose} title={m.dependencies} closeLabel={props.messages.dismiss}>
      <Stack gap="lg">
        <Form onSubmit={(event) => void props.onCreateDependency(event)}>
          <Text as="p" size="sm" tone="muted">
            {m.dependencyHint}
          </Text>
          <Field label={m.predecessor}>
            <Select name="dependsOnTaskId" defaultValue={props.tasks[0]?.id}>
              {options}
            </Select>
          </Field>
          <Field label={m.successor}>
            <Select name="task_id" defaultValue={props.tasks[1]?.id ?? props.tasks[0]?.id}>
              {options}
            </Select>
          </Field>
          <Button type="submit" icon={<Link2 />} fullWidth={true}>
            {m.linkTasks}
          </Button>
        </Form>

        <Divider />

        <Stack gap="sm">
          <Text size="sm" tone="muted">
            {m.dependencyCount(props.dependencies.length)}
          </Text>
          {props.dependencies.length ? (
            props.dependencies.map((dependency) => (
              <Relation
                key={`${dependency.task_id}-${dependency.depends_on_task_id}`}
                from={{ label: m.predecessor, value: dependency.depends_on_title || dependency.depends_on_task_id }}
                to={{ label: m.successor, value: dependency.task_title || dependency.task_id }}
              />
            ))
          ) : (
            <EmptyState>{m.emptyDependencies}</EmptyState>
          )}
        </Stack>
      </Stack>
    </Dialog>
  );
}
