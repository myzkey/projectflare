import { api, type Project } from "@projectflare/admin";
import { useEffect, useState } from "react";
import { createTaskClassifier } from "@/shared/tasks/task-filters";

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

/** Task counts per project, loaded while `enabled` and refreshed when `version` changes. */
export function useProjectSummaries(projects: Project[], enabled: boolean, version: unknown) {
  const [summaries, setSummaries] = useState<Record<string, ProjectSummary>>({});

  useEffect(() => {
    if (!enabled || version === undefined) return;
    let cancelled = false;
    void Promise.all(
      projects.map(async (project) => [project.id, await summarize(project).catch(() => null)] as const),
    ).then((entries) => {
      if (cancelled) return;
      setSummaries(Object.fromEntries(entries.filter((entry): entry is [string, ProjectSummary] => entry[1] !== null)));
    });
    return () => {
      cancelled = true;
    };
  }, [projects, enabled, version]);

  return summaries;
}
