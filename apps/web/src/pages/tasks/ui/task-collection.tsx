import {
  Button,
  EmptyState,
  GroupSection,
  Pagination,
  SearchField,
  SidePanelLayout,
  Swatch,
  Toolbar,
  ToolbarButton,
} from "@projectflare/ui";
import { Plus, Settings2 } from "lucide-react";
import { parseAsInteger, parseAsString, useQueryState } from "nuqs";
import { useMemo, useState } from "react";
import { usePermissions, useSession } from "@/entities/project";
import {
  collapseTaskRows,
  countTasks,
  flattenTasks,
  paginateTaskRows,
  type TaskRow,
  useStatusLabel,
  useTaskClassifier,
  useTasks,
  useTaskStatuses,
  withChildCounts,
} from "@/entities/task";
import { editTaskNs } from "@/features/edit-task";
import {
  AssigneeFilter,
  CompactTaskViewControls,
  matchesAssignee,
  sortTasks,
  TaskGroupSelect,
  type TaskGrouping,
  TaskSortSelect,
  TaskStatusFilter,
  useAssigneeFilter,
  useTaskFilter,
  useTaskGrouping,
  useTaskSort,
} from "@/features/filter-tasks";
import { StatusSettingsDialog, taskStatusesNs } from "@/features/manage-task-statuses";
import type { Task, TaskStatusDefinition } from "@/shared/api";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { navigate } from "@/shared/routing";
import { TaskBoard } from "@/widgets/task-board";
import { TaskDetailPanel } from "@/widgets/task-detail";
import { TaskList } from "@/widgets/task-list";
import { taskListNs } from "../i18n";

export const taskPageSize = 50;

/** The task open in the panel beside the list or board, kept in the URL (?task=). */
export function useOpenTask() {
  return useQueryState("task", parseAsString.withOptions({ history: "push" }));
}

function matchesQuery(task: Task, query: string) {
  if (!query) return true;
  const haystack = [
    task.title,
    task.task_key,
    task.assignee_name,
    task.category_name,
    task.milestone_name,
    ...task.tags,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}

type RowGroup = { key: string; title: string; color?: string; status?: string; rows: TaskRow[] };

/**
 * Splits tree-ordered rows into groups by a field of each top-level task; children stay with their parent.
 * Status groups follow the project's order of statuses, the others their first appearance; "not set" comes last.
 */
function groupRows(
  rows: TaskRow[],
  grouping: TaskGrouping,
  statuses: TaskStatusDefinition[],
  labels: { status(status: TaskStatusDefinition): string; notSet: string; unassigned: string },
): RowGroup[] {
  const groups = new Map<string, RowGroup>();
  if (grouping === "status") {
    for (const status of statuses) {
      groups.set(status.id, {
        key: status.id,
        title: labels.status(status),
        color: status.color,
        status: status.id,
        rows: [],
      });
    }
  }
  const keyOf = (task: Task): { key: string; title: string } => {
    if (grouping === "milestone")
      return { key: task.milestone_name ?? "", title: task.milestone_name || labels.notSet };
    if (grouping === "category") return { key: task.category_name ?? "", title: task.category_name || labels.notSet };
    if (grouping === "assignee") {
      return { key: task.assignee_user_id ?? "", title: task.assignee_name || labels.unassigned };
    }
    return { key: task.status, title: task.status_name || task.status };
  };
  let current: RowGroup | null = null;
  for (const row of rows) {
    if (row.depth === 0 || !current) {
      const { key, title } = keyOf(row.task);
      current = groups.get(key) ?? { key, title, rows: [] };
      groups.set(key, current);
    }
    current.rows.push(row);
  }
  const filled = [...groups.values()].filter((group) => group.rows.length);
  return [...filled.filter((group) => group.key), ...filled.filter((group) => !group.key)];
}

/**
 * The project's tasks under a toolbar of search, filters, order and grouping: as a list in groups, or as a board
 * of status columns. A task opens in a panel beside them (?task=).
 */
export function TaskCollection(props: { projectId: string | null; view: "list" | "board" }) {
  const { t, locale } = useAppTranslation(taskListNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { t: statusesT } = useAppTranslation(taskStatusesNs);
  const { t: editT } = useAppTranslation(editTaskNs);
  const { tasks } = useTasks(props.projectId);
  const statuses = useTaskStatuses(props.projectId);
  const statusLabel = useStatusLabel();
  const classifier = useTaskClassifier(props.projectId);
  const { me } = useSession();
  const [taskId, setTaskId] = useOpenTask();
  const [filter, setFilter] = useTaskFilter();
  const [assignee, setAssignee] = useAssigneeFilter();
  const [sort, setSort] = useTaskSort();
  const [grouping, setGrouping] = useTaskGrouping();
  const [query, setQuery] = useQueryState("q", parseAsString.withDefault(""));
  const [pageParam, setPageParam] = useQueryState("page", parseAsInteger.withDefault(1));
  const [statusSettingsOpen, setStatusSettingsOpen] = useState(false);
  const { canEdit, canManage } = usePermissions(props.projectId);
  const searchedTasks = useMemo(
    () => tasks.filter((task) => matchesQuery(task, query.trim()) && matchesAssignee(task, assignee, me?.id ?? null)),
    [tasks, query, assignee, me],
  );
  const counts = useMemo(() => countTasks(searchedTasks, classifier.matches), [searchedTasks, classifier]);
  const filteredTasks = useMemo(
    () => sortTasks(searchedTasks.filter(classifier.matches[filter]), sort, locale),
    [searchedTasks, classifier, filter, sort, locale],
  );
  const treeRows = useMemo(() => withChildCounts(flattenTasks(filteredTasks)), [filteredTasks]);
  // Child tasks are folded under their parent; a search shows every match.
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const visibleTasks = useMemo(
    () => (query.trim() ? treeRows : collapseTaskRows(treeRows, expanded)),
    [treeRows, expanded, query],
  );
  const toggleTask = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const pages = useMemo(() => paginateTaskRows(visibleTasks, taskPageSize), [visibleTasks]);

  const page = Math.min(Math.max(pageParam, 1), Math.max(pages.length, 1));
  const pageRows = pages[page - 1] ?? [];
  const firstRow = pages.slice(0, page - 1).reduce((count, rows) => count + rows.length, 0) + 1;
  const changePage = (next: number) => {
    void setPageParam(next, { history: "push" });
    window.scrollTo({ top: 0 });
  };
  // A new filter or search starts again from the first page.
  const refilter =
    <T,>(set: (value: T) => unknown) =>
    (value: T) => {
      void setPageParam(null);
      void set(value);
    };

  const openTask = (id: string) => void setTaskId(id);
  const list = (rows: TaskRow[]) => (
    <TaskList
      projectId={props.projectId}
      tasks={rows}
      expanded={query.trim() ? null : expanded}
      onToggle={toggleTask}
      selectedTaskId={taskId}
      onOpenTask={openTask}
    />
  );
  const groups =
    grouping === "none"
      ? []
      : groupRows(pageRows, grouping, statuses, {
          status: statusLabel,
          notSet: t("notSet"),
          unassigned: t("unassigned"),
        });

  const listView = (
    <>
      {grouping === "none" || !pageRows.length
        ? list(pageRows)
        : groups.map((group) => (
            <GroupSection
              key={group.key || "-"}
              title={group.title}
              count={group.rows.filter((row) => row.depth === 0).length}
              leading={group.color ? <Swatch color={group.color} size="sm" /> : undefined}
            >
              {list(group.rows)}
              {canEdit && group.status && (
                <div>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Plus />}
                    onClick={() =>
                      navigate(
                        { view: "newTask", projectId: props.projectId, taskId: null },
                        { search: `?status=${encodeURIComponent(group.status ?? "")}` },
                      )
                    }
                  >
                    {editT("create")}
                  </Button>
                </div>
              )}
            </GroupSection>
          ))}
      <Pagination
        page={page}
        pageCount={pages.length}
        onChange={changePage}
        label={commonT("pagination.label")}
        previousLabel={commonT("pagination.previous")}
        nextLabel={commonT("pagination.next")}
        summary={
          visibleTasks.length
            ? commonT("pagination.summary", {
                from: firstRow,
                to: firstRow + pageRows.length - 1,
                total: visibleTasks.length,
              })
            : undefined
        }
      />
    </>
  );

  return (
    <>
      <Toolbar
        compact={
          <>
            <CompactTaskViewControls
              searchLabel={t("search")}
              searchPlaceholder={t("searchPlaceholder")}
              query={query}
              onQueryChange={(next) => refilter(setQuery)(next || null)}
              filter={filter}
              counts={counts}
              onFilterChange={refilter(setFilter)}
              tasks={tasks}
              assignee={assignee}
              onAssigneeChange={(next) => refilter(setAssignee)(next === "all" ? null : next)}
              sort={sort}
              onSortChange={(next) => void setSort(next === "default" ? null : next)}
              grouping={props.view === "list" ? grouping : undefined}
              onGroupingChange={(next) => void setGrouping(next === "status" ? null : next)}
              resultCount={filteredTasks.length}
            />
            {canManage && (
              <ToolbarButton
                label={statusesT("title")}
                icon={<Settings2 aria-hidden />}
                onClick={() => setStatusSettingsOpen(true)}
              />
            )}
          </>
        }
        end={
          <>
            <TaskSortSelect value={sort} onChange={(next) => void setSort(next === "default" ? null : next)} />
            {props.view === "list" && (
              <TaskGroupSelect
                value={grouping}
                onChange={(next) => void setGrouping(next === "status" ? null : next)}
              />
            )}
            {canManage && (
              <Button variant="ghost" size="sm" icon={<Settings2 />} onClick={() => setStatusSettingsOpen(true)}>
                {statusesT("title")}
              </Button>
            )}
          </>
        }
      >
        <SearchField
          label={t("search")}
          placeholder={t("searchPlaceholder")}
          value={query}
          onChange={(event) => refilter(setQuery)(event.currentTarget.value || null)}
        />
        <TaskStatusFilter value={filter} counts={counts} onChange={refilter(setFilter)} />
        <AssigneeFilter
          tasks={tasks}
          value={assignee}
          onChange={(next) => refilter(setAssignee)(next === "all" ? null : next)}
        />
      </Toolbar>

      <SidePanelLayout
        panel={
          taskId &&
          tasks.some((task) => task.id === taskId) && (
            <TaskDetailPanel
              projectId={props.projectId}
              taskId={taskId}
              onClose={() => void setTaskId(null)}
              onOpenPage={() => navigate({ view: "task", projectId: props.projectId, taskId })}
              onEdit={() => navigate({ view: "editTask", projectId: props.projectId, taskId })}
              onOpenTask={openTask}
            />
          )
        }
      >
        {query && !filteredTasks.length ? (
          <EmptyState>{t("noMatches")}</EmptyState>
        ) : props.view === "list" ? (
          listView
        ) : (
          <TaskBoard projectId={props.projectId} tasks={filteredTasks} selectedTaskId={taskId} onOpenTask={openTask} />
        )}
      </SidePanelLayout>

      <StatusSettingsDialog
        projectId={props.projectId}
        open={statusSettingsOpen}
        onClose={() => setStatusSettingsOpen(false)}
      />
    </>
  );
}
