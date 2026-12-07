import { Button, Drawer } from "@projectflare/ui";
import { Maximize2 } from "lucide-react";
import { useQueryState } from "nuqs";
import { useTasks } from "@/entities/task";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { navigate } from "@/shared/routing";
import { TaskDetail, taskDetailNs } from "@/widgets/task-detail";
import { TaskCollection } from "./task-collection";

/** The board; a task opens in a drawer from the side (?task=), keeping the board in place. */
export function BoardPage({ projectId }: { projectId: string | null }) {
  const { t } = useAppTranslation(taskDetailNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { tasks } = useTasks(projectId);
  const [taskId, setTaskId] = useQueryState("task", { history: "push" });
  const task = tasks.find((candidate) => candidate.id === taskId) ?? null;
  const close = () => void setTaskId(null);

  return (
    <>
      <TaskCollection
        projectId={projectId}
        view="board"
        selectedTaskId={task?.id}
        onOpenTask={(id) => void setTaskId(id)}
      />
      <Drawer
        open={Boolean(task)}
        onClose={close}
        title={task?.title ?? ""}
        closeLabel={commonT("dismiss")}
        actions={
          <Button
            variant="ghost"
            size="sm"
            icon={<Maximize2 />}
            compactLabel={true}
            onClick={() => task && navigate({ view: "task", projectId, taskId: task.id })}
          >
            {t("openPage")}
          </Button>
        }
      >
        <TaskDetail
          layout="drawer"
          projectId={projectId}
          taskId={task?.id ?? null}
          onBack={close}
          onEdit={() => task && navigate({ view: "editTask", projectId, taskId: task.id })}
          onAddSubtask={() =>
            task && navigate({ view: "newTask", projectId, taskId: null }, { search: `?parent=${task.id}` })
          }
          onOpenTask={(id) => void setTaskId(id)}
        />
      </Drawer>
    </>
  );
}
