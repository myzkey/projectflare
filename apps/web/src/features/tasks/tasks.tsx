import type { Locale, Messages, Task, TaskStatusDefinition } from "@projectflare/admin";
import { Button, EmptyState, Inline, Input, Pagination, Panel } from "@projectflare/ui";
import { Columns3, ListChecks, Settings2 } from "lucide-react";
import { parseAsInteger, parseAsString, useQueryState } from "nuqs";
import { type FormEvent, useMemo, useState } from "react";
import { countTasks, createTaskClassifier, type TaskFilter } from "@/shared/tasks/task-filters";
import { StatusSettingsDialog } from "./status-settings-dialog";
import { TaskBoard } from "./task-board";
import { TaskFilterTabs } from "./task-filter-tabs";
import { TaskList } from "./task-list";
import { collapseTaskRows, flattenTasks, paginateTaskRows, withChildCounts } from "./task-tree";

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

export function Tasks(props: {
  /** The list is paginated; the board shows every matching task in status columns. */
  view: "list" | "board";
  tasks: Task[];
  statuses: TaskStatusDefinition[];
  highlightedTask: Task | null;
  filter: TaskFilter;
  onFilterChange(filter: TaskFilter): void;
  onOpenTask(id: string): void;
  onSaveTask(task: Task, patch: Partial<Task>): Promise<void>;
  onCreateStatus(event: FormEvent<HTMLFormElement>): Promise<void>;
  onSaveStatus(status: TaskStatusDefinition, patch: Partial<TaskStatusDefinition>): Promise<void>;
  messages: Messages;
  locale: Locale;
}) {
  const taskView = props.view;
  const [query, setQuery] = useQueryState("q", parseAsString.withDefault(""));
  const [pageParam, setPageParam] = useQueryState("page", parseAsInteger.withDefault(1));
  const [statusSettingsOpen, setStatusSettingsOpen] = useState(false);
  const classifier = useMemo(() => createTaskClassifier(props.statuses), [props.statuses]);
  const searchedTasks = useMemo(
    () => props.tasks.filter((task) => matchesQuery(task, query.trim())),
    [props.tasks, query],
  );
  const counts = useMemo(() => countTasks(searchedTasks, classifier.matches), [searchedTasks, classifier]);
  const filteredTasks = useMemo(
    () => searchedTasks.filter(classifier.matches[props.filter]),
    [searchedTasks, classifier, props.filter],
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
      icon={taskView === "list" ? <ListChecks /> : <Columns3 />}
      title={taskView === "list" ? props.messages.overview.tasks : props.messages.overview.boardView}
      meta={props.messages.overview.taskCount(props.tasks.length)}
      actions={
        <Button
          variant="secondary"
          size="sm"
          icon={<Settings2 />}
          compactLabel={true}
          onClick={() => setStatusSettingsOpen(true)}
        >
          {props.messages.overview.statuses}
        </Button>
      }
    >
      <Inline justify="between" gap="md" wrap={true}>
        <TaskFilterTabs
          value={props.filter}
          counts={counts}
          onChange={(filter) => {
            // A new filter or search starts again from the first page.
            void setPageParam(null);
            props.onFilterChange(filter);
          }}
          messages={props.messages}
        />
        <Input
          type="search"
          width="medium"
          value={query}
          placeholder={props.messages.overview.searchTasks}
          aria-label={props.messages.overview.searchTasks}
          onChange={(event) => {
            void setPageParam(null);
            void setQuery(event.currentTarget.value || null);
          }}
        />
      </Inline>
      {query && !filteredTasks.length ? (
        <EmptyState>{props.messages.overview.noMatches}</EmptyState>
      ) : taskView === "list" ? (
        <>
          <TaskList
            tasks={pageRows}
            expanded={query.trim() ? null : expanded}
            onToggle={toggleTask}
            statuses={props.statuses}
            selectedTask={props.highlightedTask}
            dueState={classifier.dueState}
            onSelectTask={props.onOpenTask}
            onSaveTask={props.onSaveTask}
            messages={props.messages}
            locale={props.locale}
          />
          <Pagination
            page={page}
            pageCount={pages.length}
            onChange={changePage}
            label={props.messages.overview.pagination}
            previousLabel={props.messages.overview.previousPage}
            nextLabel={props.messages.overview.nextPage}
            summary={
              visibleTasks.length
                ? props.messages.overview.pageSummary(firstRow, firstRow + pageRows.length - 1, visibleTasks.length)
                : undefined
            }
          />
        </>
      ) : (
        <TaskBoard
          tasks={filteredTasks}
          statuses={props.statuses}
          selectedTask={props.highlightedTask}
          dueState={classifier.dueState}
          onSaveTask={props.onSaveTask}
          onSelectTask={props.onOpenTask}
          messages={props.messages}
          locale={props.locale}
        />
      )}

      <StatusSettingsDialog
        open={statusSettingsOpen}
        onClose={() => setStatusSettingsOpen(false)}
        statuses={props.statuses}
        onCreateStatus={props.onCreateStatus}
        onSaveStatus={props.onSaveStatus}
        messages={props.messages}
      />
    </Panel>
  );
}
