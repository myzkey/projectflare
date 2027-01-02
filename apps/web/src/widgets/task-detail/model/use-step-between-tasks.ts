import { useState } from "react";
import type { Task } from "@/shared/api";
import { useTaskFamily } from "./use-task-family";

/**
 * How the task now shown relates to the one before: one inside it (a subtask) comes in from the end, one it is inside
 * (its parent, or further up) from the start. The tasks each is inside are remembered with it.
 */
export function useStepBetweenTasks(task: Task | null) {
  const family = useTaskFamily(task);
  const ancestorIds = family.ancestors.map((ancestor) => ancestor.id);
  const childIds = family.children.map((child) => child.id);
  const around = `${ancestorIds.join(" ")}/${childIds.join(" ")}`;
  const [shown, setShown] = useState<{
    id: string | null;
    ancestorIds: string[];
    childIds: string[];
    around: string;
    step: "forward" | "back" | null;
  }>({ id: null, ancestorIds: [], childIds: [], around: "", step: null });
  if (task && shown.id !== task.id) {
    const deeper = shown.childIds.includes(task.id) || (shown.id !== null && ancestorIds.includes(shown.id));
    const higher = shown.ancestorIds.includes(task.id);
    setShown({ id: task.id, ancestorIds, childIds, around, step: deeper ? "forward" : higher ? "back" : null });
  } else if (task && shown.around !== around) {
    // Read after the task showed (without the project's list): kept for the next step.
    setShown({ ...shown, ancestorIds, childIds, around });
  }
  return shown.step;
}
