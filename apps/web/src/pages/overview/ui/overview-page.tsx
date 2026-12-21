import {
  ArrangeBar,
  ArrangeFrame,
  type ArrangeLabels,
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
  useDragReorder,
  useScreenSize,
} from "@projectflare/ui";
import { ArrowRight, LayoutDashboard } from "lucide-react";
import { Fragment, type ReactNode, useMemo, useState } from "react";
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
import { formatShortDate, usePersonalSetting } from "@/shared/lib";
import { navigate } from "@/shared/routing";
import { ActivityFeed } from "@/widgets/activity-feed";
import { FlowMetricsCard } from "@/widgets/flow-metrics";
import { overviewNs } from "../i18n";
import { createdThisWeek, daysUntil, memberLoad, milestoneProgress } from "../model/overview-figures";
import {
  type AsideSection,
  type MainSection,
  moveSection,
  type OverviewSection,
  parseOverviewLayout,
  toggleSection,
} from "../model/overview-layout";

const dueSoonLimit = 8;
const localToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

/**
 * A project at a glance: progress, open and overdue work and the next milestone; milestones, tasks by status and
 * by member, flow metrics; beside them what the project is, what is due soon and recent updates. Each person can
 * reorder and hide these cards for themselves ("Edit layout"); the arrangement is the same in every project.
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

  const [layout, setLayout] = usePersonalSetting("projectflare.overview-layout", parseOverviewLayout);
  const [editing, setEditing] = useState(false);
  const arrangeLabels: ArrangeLabels = {
    moveUp: t("moveUp"),
    moveDown: t("moveDown"),
    hide: t("hide"),
    show: t("show"),
  };
  const mainDrag = useDragReorder("overview-main", layout.main, (id, index) =>
    setLayout(moveSection(layout, id as MainSection, { index })),
  );
  const asideDrag = useDragReorder("overview-aside", layout.aside, (id, index) =>
    setLayout(moveSection(layout, id as AsideSection, { index })),
  );

  const cards: Record<OverviewSection, { label: string; content: ReactNode }> = {
    stats: {
      label: t("summary"),
      content: (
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
      ),
    },
    milestones: {
      label: t("milestones"),
      // Without milestones the card shows only while editing, so it can still be arranged.
      content:
        milestones.length || editing ? (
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
            {milestones.length ? (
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
            ) : (
              <EmptyState>{t("noMilestones")}</EmptyState>
            )}
          </Panel>
        ) : null,
    },
    byStatus: {
      label: t("byStatus"),
      content: (
        <Panel title={t("byStatus")}>
          <BarList items={byStatus} label={t("byStatus")} />
        </Panel>
      ),
    },
    byMember: {
      label: t("byMember"),
      content: (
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
      ),
    },
    flow: { label: t("flowMetrics"), content: <FlowMetricsCard projectId={projectId} /> },
    about: {
      label: t("about"),
      content: (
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
      ),
    },
    dueSoon: {
      label: t("dueSoon"),
      content: (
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
      ),
    },
    activity: {
      label: notificationT("activity"),
      content: (
        <Panel title={notificationT("activity")}>
          <ActivityFeed projectId={projectId} />
        </Panel>
      ),
    },
  };

  const frame = (id: OverviewSection, ids: readonly string[], drag: ReturnType<typeof useDragReorder>) => (
    <ArrangeFrame
      key={id}
      label={cards[id].label}
      editing={true}
      hidden={layout.hidden.includes(id)}
      first={ids.indexOf(id) === 0}
      last={ids.indexOf(id) === ids.length - 1}
      labels={arrangeLabels}
      onMove={(delta) => setLayout(moveSection(layout, id, { delta }))}
      onToggleHidden={() => setLayout(toggleSection(layout, id))}
      drag={drag.dragProps(id)}
      dropTarget={drag.isDropTarget(id)}
    >
      {cards[id].content}
    </ArrangeFrame>
  );

  /** The main column outside editing: the cards shown, tasks by status and by member side by side when adjacent. */
  const mainCards = () => {
    const shown = layout.main.filter((id) => !layout.hidden.includes(id) && cards[id].content);
    const nodes: ReactNode[] = [];
    for (let index = 0; index < shown.length; index += 1) {
      const id = shown[index] as MainSection;
      const next = shown[index + 1];
      if ((id === "byStatus" && next === "byMember") || (id === "byMember" && next === "byStatus")) {
        nodes.push(
          <CardGrid key="split" size="split">
            {cards[id].content}
            {cards[next].content}
          </CardGrid>,
        );
        index += 1;
      } else {
        nodes.push(<Fragment key={id}>{cards[id].content}</Fragment>);
      }
    }
    return nodes;
  };

  return (
    <SplitLayout
      pairAside={true}
      aside={
        editing
          ? layout.aside.map((id) => frame(id, layout.aside, asideDrag))
          : layout.aside
              .filter((id) => !layout.hidden.includes(id))
              .map((id) => <Fragment key={id}>{cards[id].content}</Fragment>)
      }
    >
      {editing && (
        <ArrangeBar message={t("arrangeHelp")}>
          <Button variant="ghost" size="sm" onClick={() => setLayout(null)}>
            {t("resetLayout")}
          </Button>
          <Button size="sm" onClick={() => setEditing(false)}>
            {t("doneEditing")}
          </Button>
        </ArrangeBar>
      )}
      {editing ? layout.main.map((id) => frame(id, layout.main, mainDrag)) : mainCards()}
      {!editing && (
        <Inline justify="end">
          <Button variant="ghost" size="sm" icon={<LayoutDashboard />} onClick={() => setEditing(true)}>
            {t("editLayout")}
          </Button>
        </Inline>
      )}
    </SplitLayout>
  );
}
