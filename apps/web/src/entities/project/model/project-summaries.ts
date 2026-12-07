import { useQueries } from "@tanstack/react-query";
import { createTaskClassifier } from "@/entities/task/@x/project";
import { api, type Project } from "@/shared/api";

export type ProjectSummary = {
  total: number;
  done: number;
  open: number;
  overdue: number;
  /** Share of tasks in a done status, 0–100. */
  progress: number;
};

async function summarize(project: Project): Promise<ProjectSummary> {
  const [tasks, statuses] = await Promise.all([api.tasks(project.id), api.taskStatuses(project.id)]);
  const { matches } = createTaskClassifier(statuses);
  const done = tasks.filter(matches.done).length;
  return {
    total: tasks.length,
    done,
    open: tasks.filter(matches.open).length,
    overdue: tasks.filter(matches.overdue).length,
    progress: tasks.length ? (done / tasks.length) * 100 : 0,
  };
}

/** Task counts per project. */
export function useProjectSummaries(projects: Project[]): Record<string, ProjectSummary> {
  const results = useQueries({
    queries: projects.map((project) => ({
      queryKey: ["projects", project.id, "summary"],
      queryFn: () => summarize(project),
    })),
  });
  return Object.fromEntries(
    projects.flatMap((project, index) => {
      const summary = results[index]?.data;
      return summary ? [[project.id, summary]] : [];
    }),
  );
}
