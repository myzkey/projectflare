import type { Milestone } from "../domain/milestone";
import type { CalendarDate, Name } from "../domain/values";

export type MilestoneRepository = {
  /** The project's milestones, by due date (undated last), with their tasks counted. */
  list(projectId: string): Promise<Milestone[]>;
  create(milestone: Milestone): Promise<void>;
  update(milestoneId: string, patch: { name: Name; due_on: CalendarDate | null }): Promise<void>;
  /**
   * Removes the milestone and, in the same step, takes its tasks out of it: only their milestone is cleared (no
   * history event, version or updated time is written for them).
   */
  deleteAndDetachTasks(milestoneId: string): Promise<void>;
};

export type MilestoneUseCasePorts = {
  milestones: MilestoneRepository;
  ids: { create(): string };
  clock: { now(): string };
};
