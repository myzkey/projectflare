import { TaskCollection } from "./task-collection";
import { TaskDrawer, useOpenTask } from "./task-drawer";

/** The task list; a task opens in a drawer from the side (?task=), and from there on its own page. */
export function TasksPage({ projectId }: { projectId: string | null }) {
  const [taskId, setTaskId] = useOpenTask();
  return (
    <>
      <TaskCollection
        projectId={projectId}
        view="list"
        selectedTaskId={taskId}
        onOpenTask={(id) => void setTaskId(id)}
      />
      <TaskDrawer projectId={projectId} />
    </>
  );
}
