import {
  Button,
  Gantt,
  type GanttHandle,
  type GanttRow,
  type GanttScale,
  Inline,
  Panel,
  SegmentedControl,
  SegmentedItem,
  Text,
  Toast,
} from "@projectflare/ui";
import { CalendarDays, ChevronsDownUp, ChevronsUpDown, GanttChart as GanttIcon, Maximize2 } from "lucide-react";
import { parseAsArrayOf, parseAsString, parseAsStringLiteral, useQueryState } from "nuqs";
import { useMemo, useRef } from "react";
import { useProjects, useSession } from "@/entities/project";
import { useWorkspaceTasks } from "@/entities/task";
import { useAppTranslation } from "@/shared/i18n";
import { navigate } from "@/shared/routing";
import { ganttNs } from "@/widgets/gantt-chart";
import { roadmapNs } from "../i18n";
import { roadmapRows } from "../model/roadmap-rows";

const scales = ["day", "week", "month"] as const satisfies readonly GanttScale[];
const localToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

/**
 * Every project the person can see on one timeline (?scale=), each spanning its dates with its share of tasks
 * done; a project opens (?open=) to show its milestones and scheduled tasks, which open the task.
 */
export function RoadmapPage() {
  const { t } = useAppTranslation(roadmapNs);
  const { t: ganttT, locale } = useAppTranslation(ganttNs);
  const { workspace } = useSession();
  const { projects } = useProjects();
  const { tasks, truncated } = useWorkspaceTasks(workspace?.id ?? null, {
    assignee: "any",
    status: "all",
    limit: 1000,
  });
  const [scaleParam, setScale] = useQueryState("scale", parseAsStringLiteral(scales));
  const scale = scaleParam ?? "week";
  const [open, setOpen] = useQueryState("open", parseAsArrayOf(parseAsString).withDefault([]));
  const ganttRef = useRef<GanttHandle>(null);

  const visible = useMemo(
    () => projects.filter((project) => !workspace || project.workspace_id === workspace.id),
    [projects, workspace],
  );
  const rows = useMemo(() => roadmapRows(visible, tasks, new Set(open), localToday()), [visible, tasks, open]);
  const ganttRows = useMemo<GanttRow[]>(
    () =>
      rows.map((row) => ({
        id: row.id,
        label: row.label,
        depth: row.depth,
        start: row.start,
        end: row.end,
        progress: row.progress,
        color: row.color,
        alert: row.alert,
        expanded: row.expanded,
        strong: row.kind === "project",
      })),
    [rows],
  );
  const allOpen = visible.length > 0 && visible.every((project) => open.includes(project.id));

  const onRowClick = (id: string) => {
    const row = rows.find((candidate) => candidate.id === id);
    if (!row) return;
    if (row.kind === "project")
      void setOpen((current) =>
        current.includes(row.projectId)
          ? current.filter((projectId) => projectId !== row.projectId)
          : [...current, row.projectId],
      );
    else if (row.kind === "task") navigate({ view: "task", projectId: row.projectId, taskId: row.id });
  };

  return (
    <Panel
      icon={<GanttIcon />}
      title={t("title")}
      meta={t("projectCount", { count: visible.length })}
      actions={
        <Inline gap="md" wrap={true}>
          <SegmentedControl label={ganttT("scale.label")}>
            {scales.map((value) => (
              <SegmentedItem key={value} active={scale === value} onClick={() => void setScale(value)}>
                {ganttT(`scale.${value}`)}
              </SegmentedItem>
            ))}
          </SegmentedControl>
          <Inline gap="sm">
            <Button
              variant="secondary"
              size="sm"
              icon={allOpen ? <ChevronsDownUp /> : <ChevronsUpDown />}
              compactLabel={true}
              onClick={() => void setOpen(allOpen ? null : visible.map((project) => project.id))}
            >
              {allOpen ? t("collapseAll") : t("expandAll")}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<Maximize2 />}
              compactLabel={true}
              title={ganttT("fitAllHint")}
              onClick={() => ganttRef.current?.fitAll()}
            >
              {ganttT("fitAll")}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<CalendarDays />}
              compactLabel={true}
              onClick={() => ganttRef.current?.showToday()}
            >
              {ganttT("showToday")}
            </Button>
          </Inline>
        </Inline>
      }
    >
      <Text size="sm" tone="subtle">
        {t("help")}
      </Text>
      {truncated && (
        <Toast tone="warning" live={true}>
          {t("truncated")}
        </Toast>
      )}
      <Gantt
        ref={ganttRef}
        label={t("title")}
        rows={ganttRows}
        scale={scale}
        locale={locale}
        todayLabel={ganttT("today")}
        undatedLabel={t("unscheduled")}
        emptyLabel={t("noProjects")}
        onRowClick={onRowClick}
        onScaleChange={(next) => void setScale(next)}
        autoFit={scaleParam === null}
        openAt="today"
      />
    </Panel>
  );
}
