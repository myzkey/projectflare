import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { taskKeys } from "./task-cache";
import { projectMembersQuery } from "@/entities/member/@x/task";
import { api, projectQueryKey, projectSegment } from "@/shared/api";
import { createTaskJoiner, type TaskReferences } from "../model/task-references";

/** The project's statuses (a few rows), as every view of its tasks reads them. */
export function statusesQuery(projectId: string | null) {
  return { queryKey: taskKeys.statuses(projectId), queryFn: () => api.taskStatuses(projectId ?? "") };
}

export function categoriesQuery(projectId: string | null) {
  return {
    queryKey: projectQueryKey(projectId, projectSegment.categories),
    queryFn: () => api.categories(projectId ?? ""),
  };
}

export function milestonesQuery(projectId: string | null) {
  return {
    queryKey: projectQueryKey(projectId, projectSegment.milestones),
    queryFn: () => api.milestones(projectId ?? ""),
  };
}

type TaskJoiner = ReturnType<typeof createTaskJoiner>;

/** For each query client and project: the references last joined with, and their joiner. */
const joiners = new WeakMap<QueryClient, Map<string, { references: TaskReferences; joiner: TaskJoiner }>>();

/**
 * The joiner of these references, one for every view of the project's tasks: each listed task is then joined once,
 * not once for each (a calendar lists each day's tasks with a list of its own, each reading the whole list). A new
 * one only once a reference has been read again.
 */
function sharedJoiner(client: QueryClient, projectId: string | null, references: TaskReferences): TaskJoiner {
  let byProject = joiners.get(client);
  if (!byProject) {
    byProject = new Map();
    joiners.set(client, byProject);
  }
  const last = byProject.get(projectId ?? "");
  const kinds = Object.keys(references) as (keyof TaskReferences)[];
  if (last && kinds.every((kind) => last.references[kind] === references[kind])) return last.joiner;
  const joiner = createTaskJoiner(references);
  byProject.set(projectId ?? "", { references, joiner });
  return joiner;
}

/**
 * What the project's task list refers to by id (statuses, categories, milestones, members: small reads the views make
 * anyway), read while `enabled`, and the joiner that names a listed task's references (createTaskJoiner). `ready`
 * once each has come back or failed: until then a listed task cannot be shown with its names and colours. Every
 * caller with the same references gets the same joiner (sharedJoiner).
 */
export function useTaskReferences(projectId: string | null, enabled: boolean) {
  const client = useQueryClient();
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
      sharedJoiner(client, projectId, {
        statuses: statuses.data,
        categories: categories.data,
        milestones: milestones.data,
        members: members.data,
      }),
    [client, projectId, statuses.data, categories.data, milestones.data, members.data],
  );
  return { ready, joiner };
}
