import { Button, Drawer } from "@projectflare/ui";
import { Maximize2 } from "lucide-react";
import { parseAsString, useQueryState } from "nuqs";
import { useTasks } from "@/entities/task";
import { CommentForm } from "@/features/add-comment";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { navigate } from "@/shared/routing";
import { TaskDetail, taskDetailNs } from "@/widgets/task-detail";

/** The task open in the side drawer, kept in the URL (?task=). */
export function useOpenTask() {
  return useQueryState("task", parseAsString.withOptions({ history: "push" }));
}

/** Shows the task named by ?task= in a drawer from the side, keeping the list or board in place. */
export function TaskDrawer({ projectId }: { projectId: string | null }) {
  const { t } = useAppTranslation(taskDetailNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { tasks } = useTasks(projectId);
  const [taskId, setTaskId] = useOpenTask();
  const task = tasks.find((candidate) => candidate.id === taskId) ?? null;
  const close = () => void setTaskId(null);

  return (
    <Drawer
      open={Boolean(task)}
      onClose={close}
      title={task?.title ?? ""}
      closeLabel={commonT("dismiss")}
      footer={task && <CommentForm task={task} />}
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
  );
}
