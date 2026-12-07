import type { Locale, Messages, Task, TaskDependency, TaskStatusDefinition } from "@projectflare/admin";
import {
  Button,
  CheckboxField,
  EmptyState,
  Gantt,
  type GanttRow,
  type GanttScale,
  Inline,
  Panel,
  SegmentedControl,
  SegmentedItem,
} from "@projectflare/ui";
import { GanttChart, Link2 } from "lucide-react";
import { parseAsBoolean, parseAsStringLiteral, useQueryState } from "nuqs";
import { type FormEvent, useMemo, useState } from "react";
import { flattenTasks, statusColor } from "@/features/tasks/task-tree";
import { createTaskClassifier } from "@/shared/tasks/task-filters";
import { DependencyDialog } from "./dependency-dialog";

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
  const [dependenciesOpen, setDependenciesOpen] = useState(false);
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
    <>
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
            <Button
              variant="secondary"
              size="sm"
              icon={<Link2 />}
              compactLabel={true}
              onClick={() => setDependenciesOpen(true)}
            >
              {`${props.messages.plan.dependencies} ${props.dependencies.length}`}
            </Button>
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

      <DependencyDialog
        open={dependenciesOpen}
        onClose={() => setDependenciesOpen(false)}
        tasks={props.tasks}
        dependencies={props.dependencies}
        onCreateDependency={props.onCreateDependency}
        messages={props.messages}
      />
    </>
  );
}
