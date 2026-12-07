import type { Messages, Task, TaskDependency } from "@projectflare/admin";
import {
  Button,
  DescriptionList,
  EmptyState,
  Form,
  Panel,
  Select,
  SplitLayout,
  Stack,
  Timeline,
  TimelineRow,
} from "@projectflare/ui";
import { GitBranch, Link2 } from "lucide-react";
import type { FormEvent } from "react";
import { timelineBounds, timelinePosition } from "./timeline";

export function Plan(props: {
  tasks: Task[];
  dependencies: TaskDependency[];
  onCreateDependency(event: FormEvent<HTMLFormElement>): Promise<void>;
  messages: Messages;
}) {
  const bounds = timelineBounds(props.tasks);

  return (
    <SplitLayout
      aside={
        <Panel icon={<Link2 />} title={props.messages.plan.dependencies} meta={props.messages.plan.planningLinks}>
          <Form onSubmit={(event) => void props.onCreateDependency(event)}>
            <Select name="task_id">
              {props.tasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title}
                </option>
              ))}
            </Select>
            <Select name="dependsOnTaskId">
              {props.tasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title}
                </option>
              ))}
            </Select>
            <Button type="submit" icon={<Link2 />} fullWidth={true}>
              {props.messages.plan.linkTasks}
            </Button>
          </Form>
          <Stack gap="sm">
            {props.dependencies.map((dependency) => (
              <DescriptionList
                key={`${dependency.task_id}-${dependency.depends_on_task_id}`}
                items={[
                  { label: props.messages.plan.before, value: dependency.task_title || dependency.task_id },
                  {
                    label: props.messages.plan.needs,
                    value: dependency.depends_on_title || dependency.depends_on_task_id,
                  },
                ]}
              />
            ))}
          </Stack>
        </Panel>
      }
    >
      <Panel
        icon={<GitBranch />}
        title={props.messages.plan.timeline}
        meta={props.messages.plan.dependencyCount(props.dependencies.length)}
      >
        {props.tasks.length ? (
          <Timeline>
            {props.tasks.map((task) => {
              const position = timelinePosition(task, bounds);
              return <TimelineRow key={task.id} label={task.title} start={position.left} span={position.width} />;
            })}
          </Timeline>
        ) : (
          <EmptyState>{props.messages.overview.emptyStatus}</EmptyState>
        )}
      </Panel>
    </SplitLayout>
  );
}
