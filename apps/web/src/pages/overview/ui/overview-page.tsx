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
import { notificationNs } from "@/entities/notification";
import {
  countTasks,
  type TaskFilter,
  taskNs,
  useStatusLabel,
  useTaskClassifier,
  useTaskStatuses,
  useTasks,
} from "@/entities/task";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { navigate } from "@/shared/routing";
import { ActivityFeed } from "@/widgets/activity-feed";
import { FlowMetricsCard } from "@/widgets/flow-metrics";
import { TaskList } from "@/widgets/task-list";
import { overviewNs } from "../i18n";

const attentionLimit = 8;

/** A project at a glance: counts by filter, tasks that need attention, statuses, flow metrics and recent updates. */
export function OverviewPage({ projectId }: { projectId: string | null }) {
  const { t } = useAppTranslation(overviewNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { t: notificationT } = useAppTranslation(notificationNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { tasks } = useTasks(projectId);
  const statuses = useTaskStatuses(projectId);
  const classifier = useTaskClassifier(projectId);
  const statusLabel = useStatusLabel();
  const counts = useMemo(() => countTasks(tasks, classifier.matches), [tasks, classifier]);
  const attention = useMemo(
    () =>
      tasks
        .filter((task) => classifier.matches.overdue(task) || classifier.matches.dueSoon(task))
        .sort((a, b) => (a.due_on ?? "").localeCompare(b.due_on ?? ""))
        .slice(0, attentionLimit)
        .map((task) => ({ task, depth: 0 })),
    [tasks, classifier],
  );
  const byStatus = statuses
    .filter((status) => !status.is_archived)
    .map((status) => ({
      label: statusLabel(status),
      color: status.color,
      value: tasks.filter((task) => task.status === status.id).length,
    }));

  const openTasks = (filter: TaskFilter) =>
    navigate({ view: "tasks", projectId, taskId: null }, { search: filter === "all" ? "" : `?filter=${filter}` });
  const openTask = (id: string) => navigate({ view: "task", projectId, taskId: id });
  const stat = (filter: TaskFilter, icon: ReactNode, tone?: "danger" | "warning" | "success") => (
    <StatCard
      key={filter}
      label={taskT(`filter.${filter}`)}
      value={counts[filter]}
      icon={icon}
      tone={tone}
      onClick={() => openTasks(filter)}
    />
  );

  return (
    <SplitLayout
      aside={
        <Panel icon={<Activity />} title={notificationT("activity")}>
          <ActivityFeed projectId={projectId} />
        </Panel>
      }
    >
      <CardGrid size="stats">
        {stat("all", <ListChecks />)}
        {stat("open", <CircleDot />)}
        {stat("dueSoon", <AlarmClock />, "warning")}
        {stat("overdue", <Flame />, "danger")}
        {stat("done", <CheckCircle2 />, "success")}
      </CardGrid>

      <Panel
        icon={<TriangleAlert />}
        title={t("attention")}
        actions={
          <Button variant="ghost" size="sm" onClick={() => openTasks("all")}>
            {commonT("viewAll")}
          </Button>
        }
      >
        {attention.length ? (
          <TaskList projectId={projectId} tasks={attention} onOpenTask={openTask} />
        ) : (
          <EmptyState>{t("emptyAttention")}</EmptyState>
        )}
      </Panel>

      <Panel icon={<PieChart />} title={t("byStatus")}>
        <BarList items={byStatus} label={t("byStatus")} />
      </Panel>

      <FlowMetricsCard projectId={projectId} />
    </SplitLayout>
  );
}
