import {
  AvatarGroup,
  BarList,
  Button,
  CardGrid,
  EmptyState,
  FactList,
  IdLabel,
  Inline,
  LineItem,
  LineList,
  Meter,
  MilestoneItem,
  MilestoneList,
  Panel,
  SplitLayout,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Text,
  useScreenSize,
} from "@projectflare/ui";
import { ArrowRight } from "lucide-react";
import { useMemo, useState } from "react";
import { useProjectMembers } from "@/entities/member";
import { notificationNs } from "@/entities/notification";
import { projectColor, useProjects } from "@/entities/project";
import {
  countTasks,
  DueDate,
  type TaskFilter,
  useStatusLabel,
  useTaskClassifier,
  useTaskStatuses,
  useTasks,
} from "@/entities/task";
import { useAppTranslation } from "@/shared/i18n";
import { formatShortDate } from "@/shared/lib";
import { navigate } from "@/shared/routing";
import { ActivityFeed } from "@/widgets/activity-feed";
import { FlowMetricsCard } from "@/widgets/flow-metrics";
import { overviewNs } from "../i18n";
import { createdThisWeek, daysUntil, memberLoad, milestoneProgress } from "../model/overview-figures";

const dueSoonLimit = 8;
const localToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

/**
 * A project at a glance: progress, open and overdue work and the next milestone; milestones, tasks by status and
 * by member, flow metrics; beside them what the project is, what is due soon and recent updates.
 */
export function OverviewPage({ projectId }: { projectId: string | null }) {
  const { t, locale } = useAppTranslation(overviewNs);
  const { t: notificationT } = useAppTranslation(notificationNs);
  const { tasks } = useTasks(projectId);
  const { projects } = useProjects();
  const project = projects.find((candidate) => candidate.id === projectId) ?? null;
  const { members } = useProjectMembers(projectId);
  const statuses = useTaskStatuses(projectId);
  const classifier = useTaskClassifier(projectId);
  const statusLabel = useStatusLabel();
  const [today] = useState(localToday);
  // Phones show the load per member as a list; the table needs more width.
  const phone = useScreenSize() === "phone";
  const color = projectId ? projectColor(projectId) : "var(--color-fg-muted)";

  const counts = useMemo(() => countTasks(tasks, classifier.matches), [tasks, classifier]);
  const milestones = useMemo(() => milestoneProgress(tasks), [tasks]);
  const load = useMemo(
    () => memberLoad(tasks, classifier.matches.open, classifier.matches.overdue),
    [tasks, classifier],
  );
  const overdue = useMemo(() => tasks.filter(classifier.matches.overdue), [tasks, classifier]);
  const dueSoon = useMemo(
    () =>
      tasks
        .filter((task) => classifier.matches.overdue(task) || classifier.matches.dueSoon(task))
        .sort((a, b) => (a.due_on ?? "").localeCompare(b.due_on ?? ""))
        .slice(0, dueSoonLimit),
    [tasks, classifier],
  );
  const byStatus = statuses
    .filter((status) => !status.is_archived)
    .sort((a, b) => a.position - b.position)
    .map((status) => ({
      label: statusLabel(status),
      color: status.color,
      value: tasks.filter((task) => task.status === status.id).length,
    }));
  const next = milestones.find((milestone) => milestone.due >= today && milestone.done < milestone.total);
  const when = (date: string) => {
    const days = daysUntil(date, today);
    const short = formatShortDate(date, locale);
    if (days > 0) return t("daysLeft", { date: short, count: days });
    return days === 0 ? t("dueToday", { date: short }) : short;
  };
  const overdueKeys = overdue.flatMap((task) => (task.task_key ? [task.task_key] : [])).slice(0, 3);

  const openTasks = (filter: TaskFilter) =>
    navigate({ view: "tasks", projectId, taskId: null }, { search: filter === "all" ? "" : `?filter=${filter}` });
  const openTask = (id: string) => navigate({ view: "task", projectId, taskId: id });
  const progress = tasks.length ? Math.round((counts.done / tasks.length) * 100) : 0;
  const memberNames = members.map((member) => member.name || member.email);

  return (
    <SplitLayout
      pairAside={true}
      aside={
        <>
          <Panel title={t("about")}>
            <Text as="p" tone="muted" preserveLines={true}>
              {project?.description || t("noDescription")}
            </Text>
            <FactList
              items={[
                ...(project?.starts_on || project?.due_on
                  ? [
                      {
                        label: t("period"),
                        value: `${project.starts_on ? formatShortDate(project.starts_on, locale) : ""} – ${
                          project.due_on ? formatShortDate(project.due_on, locale) : ""
                        }`,
                      },
                    ]
                  : []),
                ...(memberNames.length
                  ? [{ label: t("members"), value: <AvatarGroup names={memberNames} label={t("members")} /> }]
                  : []),
              ]}
            />
          </Panel>

          <Panel title={t("dueSoon")}>
            {dueSoon.length ? (
              <LineList label={t("dueSoon")}>
                {dueSoon.map((task) => (
                  <LineItem
                    key={task.id}
                    leading={task.task_key ? <IdLabel>{task.task_key}</IdLabel> : undefined}
                    title={task.title}
                    onClick={() => openTask(task.id)}
                    trailing={
                      <>
                        <DueDate value={task.due_on} state={classifier.dueState(task)} />
                        {task.assignee_name && <AvatarGroup names={[task.assignee_name]} />}
                      </>
                    }
                  />
                ))}
              </LineList>
            ) : (
              <EmptyState>{t("emptyDueSoon")}</EmptyState>
            )}
          </Panel>

          <Panel title={notificationT("activity")}>
            <ActivityFeed projectId={projectId} />
          </Panel>
        </>
      }
    >
      <CardGrid size="stats">
        <StatCard
          label={t("progress")}
          value={`${progress}%`}
          meter={progress}
          caption={t("progressCaption", { done: counts.done, total: tasks.length })}
          onClick={() => openTasks("all")}
        />
        <StatCard
          label={t("open")}
          value={counts.open}
          caption={t("openCaption", { count: createdThisWeek(tasks) })}
          onClick={() => openTasks("open")}
        />
        <StatCard
          label={t("overdue")}
          value={counts.overdue}
          tone={counts.overdue ? "danger" : "default"}
          caption={
            overdueKeys.length
              ? overdueKeys.join(" · ")
              : counts.overdue
                ? t("dueSoonCaption", { count: counts.dueSoon })
                : t("noOverdue")
          }
          onClick={() => openTasks("overdue")}
        />
        <StatCard
          label={t("nextMilestone")}
          value={next?.name ?? "—"}
          caption={next ? when(next.due) : t("noMilestone")}
        />
      </CardGrid>

      {milestones.length > 0 && (
        <Panel
          title={t("milestones")}
          actions={
            <Button
              variant="ghost"
              size="sm"
              icon={<ArrowRight />}
              onClick={() => navigate({ view: "plan", projectId, taskId: null })}
            >
              {t("toGantt")}
            </Button>
          }
        >
          <MilestoneList label={t("milestones")}>
            {milestones.map((milestone) => {
              const share = milestone.total ? (milestone.done / milestone.total) * 100 : 0;
              return (
                <MilestoneItem
                  key={milestone.id}
                  name={milestone.name}
                  meta={when(milestone.due)}
                  progress={share}
                  color={share === 100 ? "var(--color-done)" : color}
                />
              );
            })}
          </MilestoneList>
        </Panel>
      )}

      <CardGrid size="split">
        <Panel title={t("byStatus")}>
          <BarList items={byStatus} label={t("byStatus")} />
        </Panel>
        <Panel title={t("byMember")}>
          {load.length && phone ? (
            <LineList label={t("byMember")}>
              {load.map((entry) => (
                <LineItem
                  key={entry.userId ?? "unassigned"}
                  label={`${entry.name ?? t("unassigned")}: ${t("openTasks")} ${entry.open}, ${t("overdue")} ${entry.overdue}, ${t("share")} ${entry.share}%`}
                  leading={entry.name ? <AvatarGroup names={[entry.name]} /> : undefined}
                  title={entry.name ?? t("unassigned")}
                  trailing={
                    <>
                      <Text numeric={true} tone="muted">
                        {entry.open}
                      </Text>
                      {entry.overdue > 0 && (
                        <Text numeric={true} tone="danger" weight="medium">
                          {entry.overdue}
                        </Text>
                      )}
                      <Meter value={entry.share} tone={entry.userId && entry.share > 50 ? "accent" : "default"} />
                    </>
                  }
                />
              ))}
            </LineList>
          ) : load.length ? (
            <Table label={t("byMember")}>
              <TableHead>
                <TableHeaderCell primary={true}>{t("member")}</TableHeaderCell>
                <TableHeaderCell width="xs">{t("openTasks")}</TableHeaderCell>
                <TableHeaderCell width="xs">{t("overdue")}</TableHeaderCell>
                <TableHeaderCell width="md" hideWhenNarrow="sm">
                  {t("share")}
                </TableHeaderCell>
              </TableHead>
              <TableBody>
                {load.map((entry) => (
                  <TableRow key={entry.userId ?? "unassigned"}>
                    <TableCell primary={true}>
                      <Inline gap="sm">
                        {entry.name && <AvatarGroup names={[entry.name]} />}
                        <Text truncate={true} tone={entry.userId ? "default" : "subtle"}>
                          {entry.name ?? t("unassigned")}
                        </Text>
                      </Inline>
                    </TableCell>
                    <TableCell>
                      <Text numeric={true}>{entry.open}</Text>
                    </TableCell>
                    <TableCell>
                      <Text
                        numeric={true}
                        tone={entry.overdue ? "danger" : "subtle"}
                        weight={entry.overdue ? "medium" : "regular"}
                      >
                        {entry.overdue}
                      </Text>
                    </TableCell>
                    <TableCell hideWhenNarrow="sm">
                      <Meter value={entry.share} tone={entry.userId && entry.share > 50 ? "accent" : "default"} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <EmptyState>{t("noTasks")}</EmptyState>
          )}
        </Panel>
      </CardGrid>

      <FlowMetricsCard projectId={projectId} />
    </SplitLayout>
  );
}
