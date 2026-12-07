import type { Locale, Messages, Notification, Task, TaskStatusDefinition } from "@projectflare/admin";
import { BarList, Button, CardGrid, EmptyState, Panel, SplitLayout, StatCard } from "@projectflare/ui";
import {
  Activity,
  AlarmClock,
  CheckCircle2,
  CircleDot,
  Flame,
  ListChecks,
  PieChart,
  TriangleAlert,
} from "lucide-react";
import { type ReactNode, useMemo } from "react";
import { TaskList } from "@/features/tasks/task-list";
import { statusLabel } from "@/shared/tasks/status-label";
import { countTasks, createTaskClassifier, type TaskFilter } from "@/shared/tasks/task-filters";
import { ActivityFeed } from "./activity-feed";

const attentionLimit = 8;

export function Overview(props: {
  tasks: Task[];
  statuses: TaskStatusDefinition[];
  notifications: Notification[];
  hasMoreNotifications: boolean;
  onLoadMoreNotifications(): Promise<void>;
  onOpenTask(id: string): void;
  onOpenTasks(filter: TaskFilter): void;
  onSaveTask(task: Task, patch: Partial<Task>): Promise<void>;
  messages: Messages;
  locale: Locale;
}) {
  const classifier = useMemo(() => createTaskClassifier(props.statuses), [props.statuses]);
  const counts = useMemo(() => countTasks(props.tasks, classifier.matches), [props.tasks, classifier]);
  const attention = useMemo(
    () =>
      props.tasks
        .filter((task) => classifier.matches.overdue(task) || classifier.matches.dueSoon(task))
        .sort((a, b) => (a.due_on ?? "").localeCompare(b.due_on ?? ""))
        .slice(0, attentionLimit)
        .map((task) => ({ task, depth: 0 })),
    [props.tasks, classifier],
  );
  const byStatus = useMemo(
    () =>
      props.statuses
        .filter((status) => !status.is_archived)
        .map((status) => ({
          label: statusLabel(status, props.messages),
          color: status.color,
          value: props.tasks.filter((task) => task.status === status.id).length,
        })),
    [props.statuses, props.tasks, props.messages],
  );

  const stat = (filter: TaskFilter, label: string, icon: ReactNode, tone?: "danger" | "warning" | "success") => (
    <StatCard
      key={filter}
      label={label}
      value={counts[filter]}
      icon={icon}
      tone={tone}
      onClick={() => props.onOpenTasks(filter)}
    />
  );

  return (
    <SplitLayout
      aside={
        <Panel icon={<Activity />} title={props.messages.overview.activity}>
          <ActivityFeed
            notifications={props.notifications}
            hasMore={props.hasMoreNotifications}
            onLoadMore={props.onLoadMoreNotifications}
            messages={props.messages}
            locale={props.locale}
          />
        </Panel>
      }
    >
      <CardGrid size="stats">
        {stat("all", props.messages.overview.filterAll, <ListChecks />)}
        {stat("open", props.messages.metrics.open, <CircleDot />)}
        {stat("dueSoon", props.messages.overview.filterDueSoon, <AlarmClock />, "warning")}
        {stat("overdue", props.messages.metrics.overdue, <Flame />, "danger")}
        {stat("done", props.messages.metrics.done, <CheckCircle2 />, "success")}
      </CardGrid>

      <Panel
        icon={<TriangleAlert />}
        title={props.messages.overview.attention}
        actions={
          <Button variant="ghost" size="sm" onClick={() => props.onOpenTasks("all")}>
            {props.messages.overview.viewAll}
          </Button>
        }
      >
        {attention.length ? (
          <TaskList
            tasks={attention}
            statuses={props.statuses}
            selectedTask={null}
            dueState={classifier.dueState}
            onSelectTask={props.onOpenTask}
            onSaveTask={props.onSaveTask}
            messages={props.messages}
            locale={props.locale}
          />
        ) : (
          <EmptyState>{props.messages.overview.emptyAttention}</EmptyState>
        )}
      </Panel>

      <Panel icon={<PieChart />} title={props.messages.overview.byStatus}>
        <BarList items={byStatus} label={props.messages.overview.byStatus} />
      </Panel>
    </SplitLayout>
  );
}
