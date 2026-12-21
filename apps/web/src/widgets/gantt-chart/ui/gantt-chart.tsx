import {
  Button,
  CheckboxField,
  EmptyState,
  Gantt,
  type GanttHandle,
  type GanttRow,
  type GanttScale,
  Inline,
  Panel,
  SegmentedControl,
  SegmentedItem,
} from "@projectflare/ui";
import { CalendarDays, GanttChart as GanttIcon, Link2, Maximize2 } from "lucide-react";
import { parseAsBoolean, parseAsStringLiteral, useQueryState } from "nuqs";
import { useMemo, useRef, useState } from "react";
import { useDependencies } from "@/entities/dependency";
import { usePermissions } from "@/entities/project";
import {
  flattenTasks,
  statusColor,
  useTaskClassifier,
  useTaskStatuses,
  useTasks,
  useUpdateTask,
} from "@/entities/task";
import { DependencyDialog } from "@/features/link-tasks";
import { useAppTranslation } from "@/shared/i18n";
import { ganttNs } from "../i18n";

const scales = ["day", "week", "month"] as const satisfies readonly GanttScale[];

/** A project's scheduled tasks on a timeline; bars can be dragged to change their dates. */
export function GanttChart(props: { projectId: string | null; onOpenTask(id: string): void }) {
  const { t, locale } = useAppTranslation(ganttNs);
  const { tasks } = useTasks(props.projectId);
  const statuses = useTaskStatuses(props.projectId);
  const classifier = useTaskClassifier(props.projectId);
  const dependencies = useDependencies(props.projectId);
  const updateTask = useUpdateTask(props.projectId);
  const { canEdit } = usePermissions(props.projectId);
  const [dependenciesOpen, setDependenciesOpen] = useState(false);
  // No ?scale= yet: the chart picks the scale that shows every scheduled task.
  const [scaleParam, setScale] = useQueryState("scale", parseAsStringLiteral(scales));
  const scale = scaleParam ?? "day";
  const ganttRef = useRef<GanttHandle>(null);
  const [showUndated, setShowUndated] = useQueryState("undated", parseAsBoolean.withDefault(false));
  const datedCount = tasks.filter((task) => task.starts_on || task.due_on).length;

  const rows = useMemo<GanttRow[]>(
    () =>
      flattenTasks(showUndated ? tasks : tasks.filter((task) => task.starts_on || task.due_on)).map(
        ({ task, depth }) => ({
          id: task.id,
          label: task.title,
          depth,
          start: task.starts_on,
          end: task.due_on,
          progress: classifier.matches.done(task) ? 100 : task.progress,
          color: statusColor(task, statuses),
          alert: classifier.dueState(task) === "overdue",
        }),
      ),
    [tasks, statuses, showUndated, classifier],
  );
  const links = useMemo(
    () => dependencies.map((dependency) => ({ from: dependency.depends_on_task_id, to: dependency.task_id })),
    [dependencies],
  );

  return (
    <>
      <Panel
        icon={<GanttIcon />}
        title={t("title")}
        meta={t("datedCount", { dated: datedCount, total: tasks.length })}
        actions={
          <Inline gap="md" wrap={true}>
            <CheckboxField
              label={t("showUndated")}
              checked={showUndated}
              onChange={(event) => setShowUndated(event.currentTarget.checked)}
            />
            <SegmentedControl label={t("scale.label")}>
              {scales.map((value) => (
                <SegmentedItem key={value} active={scale === value} onClick={() => setScale(value)}>
                  {t(`scale.${value}`)}
                </SegmentedItem>
              ))}
            </SegmentedControl>
            {rows.length > 0 && (
              <Inline gap="sm">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Maximize2 />}
                  compactLabel={true}
                  title={t("fitAllHint")}
                  onClick={() => ganttRef.current?.fitAll()}
                >
                  {t("fitAll")}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<CalendarDays />}
                  compactLabel={true}
                  title={t("showToday")}
                  onClick={() => ganttRef.current?.showToday()}
                >
                  {t("showToday")}
                </Button>
              </Inline>
            )}
            <Button
              variant="secondary"
              size="sm"
              disabled={!canEdit}
              icon={<Link2 />}
              compactLabel={true}
              onClick={() => setDependenciesOpen(true)}
            >
              {`${t("dependencies")} ${dependencies.length}`}
            </Button>
          </Inline>
        }
      >
        {rows.length ? (
          <Gantt
            ref={ganttRef}
            label={t("title")}
            rows={rows}
            links={links}
            scale={scale}
            locale={locale}
            todayLabel={t("today")}
            undatedLabel={t("undated")}
            onRowClick={props.onOpenTask}
            onRowChange={
              canEdit
                ? (id, dates) => {
                    const task = tasks.find((candidate) => candidate.id === id);
                    if (task) updateTask.mutate({ task, patch: { starts_on: dates.start, due_on: dates.end } });
                  }
                : undefined
            }
            dragHint={t("dragHint")}
            onScaleChange={(next) => void setScale(next)}
            autoFit={scaleParam === null}
          />
        ) : (
          <EmptyState>{t("empty")}</EmptyState>
        )}
      </Panel>

      <DependencyDialog
        projectId={props.projectId}
        open={dependenciesOpen}
        onClose={() => setDependenciesOpen(false)}
      />
    </>
  );
}
