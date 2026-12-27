import type { Milestone } from "../domain/milestone";
import type { CalendarDate, Name } from "../domain/values";
import type { Clock } from "./clock";

export type MilestoneRepository = {
  /** The project's milestones, by due date (undated last), with their tasks counted. */
  list(projectId: string): Promise<Milestone[]>;
  /** Stores the milestone as given, its times (the use case's clock) too. */
  create(milestone: Milestone): Promise<void>;
  update(milestoneId: string, patch: MilestoneUpdatePatch): Promise<void>;
  /**
   * Removes the milestone and, in the same step, takes its tasks out of it: only their milestone is cleared (no
   * history event, version or updated time is written for them).
   */
  deleteAndDetachTasks(milestoneId: string): Promise<void>;
};

/** What a milestone's update writes: its name, its date (null: none) and the use case's clock time. */
export type MilestoneUpdatePatch = { name: Name; dueOn: CalendarDate | null; updatedAt: string };

export type MilestoneUseCasePorts = {
  milestones: MilestoneRepository;
  ids: { create(): string };
  clock: Clock;
};
