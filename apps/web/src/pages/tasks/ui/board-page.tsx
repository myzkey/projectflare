import { TaskCollection } from "./task-collection";
import { TaskDrawer, useOpenTask } from "./task-drawer";

/** The board; a task opens in a drawer from the side (?task=). */
export function BoardPage({ projectId }: { projectId: string | null }) {
  const [taskId, setTaskId] = useOpenTask();
  return (
    <>
      <TaskCollection
        projectId={projectId}
        view="board"
        selectedTaskId={taskId}
        onOpenTask={(id) => void setTaskId(id)}
      />
      <TaskDrawer projectId={projectId} />
    </>
  );
}
