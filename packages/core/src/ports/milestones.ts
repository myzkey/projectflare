import type { Milestone } from "../domain/milestone";
import type { CalendarDate, Name } from "../domain/values";

export type MilestoneRepository = {
  /** The project's milestones, by due date (undated last), with their tasks counted. */
  list(projectId: string): Promise<Milestone[]>;
  create(milestone: Milestone): Promise<void>;
  update(milestoneId: string, patch: { name: Name; due_on: CalendarDate | null }): Promise<void>;
  /** Removes the milestone; its tasks stay, in no milestone. */
  delete(milestoneId: string): Promise<void>;
};

export type MilestoneUseCasePorts = {
  milestones: MilestoneRepository;
  ids: { create(): string };
  clock: { now(): string };
};
