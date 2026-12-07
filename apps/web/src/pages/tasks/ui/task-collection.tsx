import { Button, EmptyState, Inline, Input, Pagination, Panel } from "@projectflare/ui";
import { Columns3, ListChecks, Settings2 } from "lucide-react";
import { parseAsInteger, parseAsString, useQueryState } from "nuqs";
import { useMemo, useState } from "react";
import { usePermissions } from "@/entities/project";
import {
  collapseTaskRows,
  countTasks,
  flattenTasks,
  paginateTaskRows,
  taskNs,
  useTaskClassifier,
  useTasks,
  withChildCounts,
} from "@/entities/task";
import { TaskFilterTabs, useTaskFilter } from "@/features/filter-tasks";
import { StatusSettingsDialog, taskStatusesNs } from "@/features/manage-task-statuses";
import type { Task } from "@/shared/api";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { TaskBoard } from "@/widgets/task-board";
import { TaskList } from "@/widgets/task-list";
import { taskListNs } from "../i18n";

export const taskPageSize = 50;

function matchesQuery(task: Task, query: string) {
  if (!query) return true;
  const haystack = [task.title, task.assignee_name, task.category_name, task.milestone_name, ...task.tags]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}

/** The project's tasks with filters and search: as a paginated list, or as a board of status columns. */
export function TaskCollection(props: {
  projectId: string | null;
  view: "list" | "board";
  selectedTaskId?: string | null;
  onOpenTask(id: string): void;
}) {
  const { t } = useAppTranslation(taskListNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { t: statusesT } = useAppTranslation(taskStatusesNs);
  const { tasks } = useTasks(props.projectId);
  const classifier = useTaskClassifier(props.projectId);
  const [filter, setFilter] = useTaskFilter();
  const [query, setQuery] = useQueryState("q", parseAsString.withDefault(""));
  const [pageParam, setPageParam] = useQueryState("page", parseAsInteger.withDefault(1));
  const [statusSettingsOpen, setStatusSettingsOpen] = useState(false);
  const { canManage } = usePermissions(props.projectId);
  const searchedTasks = useMemo(() => tasks.filter((task) => matchesQuery(task, query.trim())), [tasks, query]);
  const counts = useMemo(() => countTasks(searchedTasks, classifier.matches), [searchedTasks, classifier]);
  const filteredTasks = useMemo(
    () => searchedTasks.filter(classifier.matches[filter]),
    [searchedTasks, classifier, filter],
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

  return (
    <Panel
      icon={props.view === "list" ? <ListChecks /> : <Columns3 />}
      title={props.view === "list" ? taskT("tasks") : t("board")}
      meta={taskT("count", { count: tasks.length })}
      actions={
        canManage && (
          <Button
            variant="secondary"
            size="sm"
            icon={<Settings2 />}
            compactLabel={true}
            onClick={() => setStatusSettingsOpen(true)}
          >
            {statusesT("title")}
          </Button>
        )
      }
    >
      <Inline justify="between" gap="md" wrap={true}>
        <TaskFilterTabs
          value={filter}
          counts={counts}
          onChange={(next) => {
            // A new filter or search starts again from the first page.
            void setPageParam(null);
            void setFilter(next);
          }}
        />
        <Input
          type="search"
          width="medium"
          value={query}
          placeholder={t("search")}
          aria-label={t("search")}
          onChange={(event) => {
            void setPageParam(null);
            void setQuery(event.currentTarget.value || null);
          }}
        />
      </Inline>
      {query && !filteredTasks.length ? (
        <EmptyState>{t("noMatches")}</EmptyState>
      ) : props.view === "list" ? (
        <>
          <TaskList
            projectId={props.projectId}
            tasks={pageRows}
            expanded={query.trim() ? null : expanded}
            onToggle={toggleTask}
            selectedTaskId={props.selectedTaskId}
            onOpenTask={props.onOpenTask}
          />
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
      ) : (
        <TaskBoard
          projectId={props.projectId}
          tasks={filteredTasks}
          selectedTaskId={props.selectedTaskId}
          onOpenTask={props.onOpenTask}
        />
      )}

      <StatusSettingsDialog
        projectId={props.projectId}
        open={statusSettingsOpen}
        onClose={() => setStatusSettingsOpen(false)}
      />
    </Panel>
  );
}
