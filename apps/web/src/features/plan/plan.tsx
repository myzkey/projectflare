import type { Locale, Messages, Task, TaskDependency, TaskStatusDefinition } from "@projectflare/admin";
import {
  Button,
  CheckboxField,
  EmptyState,
  Field,
  Form,
  Gantt,
  type GanttRow,
  type GanttScale,
  Inline,
  Panel,
  Relation,
  SegmentedControl,
  SegmentedItem,
  Select,
  Stack,
  Text,
} from "@projectflare/ui";
import { GanttChart, Link2 } from "lucide-react";
import { parseAsBoolean, parseAsStringLiteral, useQueryState } from "nuqs";
import { type FormEvent, useMemo } from "react";
import { flattenTasks, statusColor } from "@/features/tasks/task-tree";
import { createTaskClassifier } from "@/shared/tasks/task-filters";

const scales = ["day", "week", "month"] as const satisfies readonly GanttScale[];

export function Plan(props: {
  tasks: Task[];
  statuses: TaskStatusDefinition[];
  dependencies: TaskDependency[];
  onCreateDependency(event: FormEvent<HTMLFormElement>): Promise<void>;
  onOpenTask(id: string): void;
  onSaveTask(task: Task, patch: Partial<Task>): Promise<void>;
  messages: Messages;
  locale: Locale;
}) {
  const [scale, setScale] = useQueryState("scale", parseAsStringLiteral(scales).withDefault("day"));
  const [showUndated, setShowUndated] = useQueryState("undated", parseAsBoolean.withDefault(false));
  const classifier = useMemo(() => createTaskClassifier(props.statuses), [props.statuses]);
  const datedCount = props.tasks.filter((task) => task.starts_on || task.due_on).length;

  const rows = useMemo<GanttRow[]>(
    () =>
      flattenTasks(showUndated ? props.tasks : props.tasks.filter((task) => task.starts_on || task.due_on)).map(
        ({ task, depth }) => ({
          id: task.id,
          label: task.title,
          depth,
          start: task.starts_on,
          end: task.due_on,
          progress: classifier.matches.done(task) ? 100 : task.progress,
          color: statusColor(task, props.statuses),
          alert: classifier.dueState(task) === "overdue",
        }),
      ),
    [props.tasks, props.statuses, showUndated, classifier],
  );
  const links = useMemo(
    () => props.dependencies.map((dependency) => ({ from: dependency.depends_on_task_id, to: dependency.task_id })),
    [props.dependencies],
  );
  const scaleLabel: Record<GanttScale, string> = {
    day: props.messages.plan.scaleDay,
    week: props.messages.plan.scaleWeek,
    month: props.messages.plan.scaleMonth,
  };

  return (
    <Stack gap="lg">
      <Panel
        icon={<GanttChart />}
        title={props.messages.plan.gantt}
        meta={props.messages.plan.datedCount(datedCount, props.tasks.length)}
        actions={
          <Inline gap="md" wrap={true}>
            <CheckboxField
              label={props.messages.plan.showUndated}
              checked={showUndated}
              onChange={(event) => setShowUndated(event.currentTarget.checked)}
            />
            <SegmentedControl label={props.messages.plan.scale}>
              {scales.map((value) => (
                <SegmentedItem key={value} active={scale === value} onClick={() => setScale(value)}>
                  {scaleLabel[value]}
                </SegmentedItem>
              ))}
            </SegmentedControl>
          </Inline>
        }
      >
        {rows.length ? (
          <Gantt
            label={props.messages.plan.gantt}
            rows={rows}
            links={links}
            scale={scale}
            locale={props.locale}
            todayLabel={props.messages.plan.today}
            undatedLabel={props.messages.plan.undated}
            onRowClick={props.onOpenTask}
            onRowChange={(id, dates) => {
              const task = props.tasks.find((candidate) => candidate.id === id);
              if (task) void props.onSaveTask(task, { starts_on: dates.start, due_on: dates.end });
            }}
            dragHint={props.messages.plan.dragHint}
          />
        ) : (
          <EmptyState>{props.messages.plan.emptyGantt}</EmptyState>
        )}
      </Panel>

      <Panel
        icon={<Link2 />}
        title={props.messages.plan.dependencies}
        meta={props.messages.plan.dependencyCount(props.dependencies.length)}
      >
        <Text as="p" size="sm" tone="muted">
          {props.messages.plan.dependencyHint}
        </Text>
        <Form layout="row" align="end" onSubmit={(event) => void props.onCreateDependency(event)}>
          <Field label={props.messages.plan.predecessor}>
            <Select name="dependsOnTaskId">
              {props.tasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={props.messages.plan.successor}>
            <Select name="task_id">
              {props.tasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit" icon={<Link2 />}>
            {props.messages.plan.linkTasks}
          </Button>
        </Form>
        <Stack gap="sm">
          {props.dependencies.map((dependency) => (
            <Relation
              key={`${dependency.task_id}-${dependency.depends_on_task_id}`}
              from={{
                label: props.messages.plan.predecessor,
                value: dependency.depends_on_title || dependency.depends_on_task_id,
              }}
              to={{ label: props.messages.plan.successor, value: dependency.task_title || dependency.task_id }}
            />
          ))}
        </Stack>
      </Panel>
    </Stack>
  );
}
