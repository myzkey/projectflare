import type { Project, Task } from "@/shared/api";

export type RoadmapRow = {
  /** "project:<id>", "milestone:<id>" or the task's id. */
  id: string;
  kind: "project" | "milestone" | "task";
  projectId: string;
  label: string;
  depth: number;
  start: string | null;
  end: string | null;
  progress: number;
  color?: string;
  alert: boolean;
  /** Projects only: whether its milestones and tasks are shown. */
  expanded?: boolean;
};

/** Projects have no color of their own: one calm color sets them apart from their tasks' status colors. */
const projectColor = "var(--color-sky-600)";

const minDate = (values: (string | null | undefined)[]) =>
  values.filter((value): value is string => Boolean(value)).sort()[0] ?? null;
const maxDate = (values: (string | null | undefined)[]) =>
  values
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1) ?? null;

/**
 * The rows of the portfolio timeline: one per project, spanning its own start and due dates (or, where unset,
 * its tasks'), with the share of its tasks done; under an expanded project, its milestones (from its tasks) and
 * its scheduled tasks. Projects with nothing scheduled still get a row, without a bar.
 */
export function roadmapRows(projects: Project[], tasks: Task[], expanded: Set<string>, today: string): RoadmapRow[] {
  const byProject = new Map<string, Task[]>();
  for (const task of tasks) byProject.set(task.project_id, [...(byProject.get(task.project_id) ?? []), task]);

  return projects.flatMap((project) => {
    const own = byProject.get(project.id) ?? [];
    const done = own.filter((task) => Number(task.status_is_done)).length;
    const start = project.starts_on ?? minDate(own.flatMap((task) => [task.starts_on, task.due_on]));
    const end = project.due_on ?? maxDate(own.flatMap((task) => [task.starts_on, task.due_on]));
    const open = expanded.has(project.id);
    const row: RoadmapRow = {
      id: `project:${project.id}`,
      kind: "project",
      projectId: project.id,
      label: project.name,
      depth: 0,
      start,
      // A single date is drawn as a point: a project with only one is still a span of that day.
      end: end ?? start,
      progress: own.length ? Math.round((done / own.length) * 100) : 0,
      color: projectColor,
      alert: Boolean(project.due_on && project.due_on < today && done < own.length),
      expanded: open,
    };
    if (!open) return [row];

    const milestones = new Map<string, RoadmapRow>();
    for (const task of own) {
      if (!task.milestone_id || !task.milestone_due_on || milestones.has(task.milestone_id)) continue;
      milestones.set(task.milestone_id, {
        id: `milestone:${task.milestone_id}`,
        kind: "milestone",
        projectId: project.id,
        label: task.milestone_name ?? task.milestone_id,
        depth: 1,
        start: null,
        end: task.milestone_due_on,
        progress: 0,
        color: "var(--color-zinc-700)",
        alert: false,
      });
    }
    const scheduled = own
      .filter((task) => task.starts_on || task.due_on)
      .sort((a, b) => (a.starts_on ?? a.due_on ?? "").localeCompare(b.starts_on ?? b.due_on ?? ""))
      .map<RoadmapRow>((task) => {
        const isDone = Boolean(Number(task.status_is_done));
        return {
          id: task.id,
          kind: "task",
          projectId: project.id,
          label: task.title,
          depth: 1,
          start: task.starts_on,
          end: task.due_on,
          progress: isDone ? 100 : task.progress,
          color: task.status_color ?? undefined,
          alert: Boolean(!isDone && task.due_on && task.due_on < today),
        };
      });
    return [row, ...[...milestones.values()].sort((a, b) => (a.end ?? "").localeCompare(b.end ?? "")), ...scheduled];
  });
}
