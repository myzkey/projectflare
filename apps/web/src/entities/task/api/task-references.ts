import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { projectKey, taskKeys } from "./task-cache";
import { projectMembersQuery } from "@/entities/member/@x/task";
import { api } from "@/shared/api";
import { createTaskJoiner } from "../model/task-references";

/** The project's statuses (a few rows), as every view of its tasks reads them. */
export function statusesQuery(projectId: string | null) {
  return { queryKey: taskKeys.statuses(projectId), queryFn: () => api.taskStatuses(projectId ?? "") };
}

export function categoriesQuery(projectId: string | null) {
  return {
    queryKey: [...projectKey(projectId), "categories"] as const,
    queryFn: () => api.categories(projectId ?? ""),
  };
}

export function milestonesQuery(projectId: string | null) {
  return {
    queryKey: [...projectKey(projectId), "milestones"] as const,
    queryFn: () => api.milestones(projectId ?? ""),
  };
}

/**
 * What the project's task list refers to by id (statuses, categories, milestones, members: small reads the views make
 * anyway), read while `enabled`, and the joiner that names a listed task's references (createTaskJoiner). `ready`
 * once each has come back or failed: until then a listed task cannot be shown with its names and colours.
 */
export function useTaskReferences(projectId: string | null, enabled: boolean) {
  const on = enabled && Boolean(projectId);
  const statuses = useQuery({ ...statusesQuery(projectId), enabled: on });
  const categories = useQuery({ ...categoriesQuery(projectId), enabled: on });
  const milestones = useQuery({ ...milestonesQuery(projectId), enabled: on });
  const members = useQuery({ ...projectMembersQuery(projectId), enabled: on });
  const queries = [statuses, categories, milestones, members];
  // One that failed does not hold the tasks back, nor again while it is read once more (another view mounting).
  const ready = queries.every((query) => query.data !== undefined || query.errorUpdateCount > 0);
  const joiner = useMemo(
    () =>
      createTaskJoiner({
        statuses: statuses.data,
        categories: categories.data,
        milestones: milestones.data,
        members: members.data,
      }),
    [statuses.data, categories.data, milestones.data, members.data],
  );
  return { ready, joiner };
}
