import { navigate } from "@/shared/routing";
import { TaskCollection } from "./task-collection";

/** The task list; a task opens on its own page. */
export function TasksPage({ projectId }: { projectId: string | null }) {
  return (
    <TaskCollection
      projectId={projectId}
      view="list"
      onOpenTask={(id) => navigate({ view: "task", projectId, taskId: id })}
    />
  );
}
