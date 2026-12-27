import { ApplicationError } from "../../domain/errors";
import { nameKey } from "../../domain/names";
import { type Milestone, parseMilestoneName } from "../../domain/milestone";
import type { MilestoneUseCasePorts } from "../../ports/milestones";
import { type CalendarDate, type Name, parseCalendarDate, storedValue } from "../../domain/values";

export function listMilestonesUseCase(projectId: string, ports: MilestoneUseCasePorts): Promise<Milestone[]> {
  return ports.milestones.list(projectId);
}

/** A new milestone of the project: a name not used by another of its milestones, and a due date or none. */
export async function createMilestoneUseCase(
  input: { projectId: string; name?: unknown; dueOn?: unknown },
  ports: MilestoneUseCasePorts,
): Promise<Milestone> {
  const dueOn = checkDate(input.dueOn);
  const existing = await ports.milestones.list(input.projectId);
  const name = checkName(input.name, existing, null);
  const now = ports.clock.now();
  const milestone: Milestone = {
    id: ports.ids.create(),
    projectId: input.projectId,
    name,
    dueOn,
    createdAt: now,
    updatedAt: now,
  };
  // The list read above may be stale: one made at the same time under the same name (case aside) is refused alike.
  if (!(await ports.milestones.create(milestone))) throw new ApplicationError("milestone_name_taken", 409);
  return { ...milestone, taskCount: 0, doneCount: 0 };
}

/** Renames a milestone or changes its date; what is left out stays as it is (null clears the date). */
export async function updateMilestoneUseCase(
  input: { projectId: string; milestoneId: string; name?: unknown; dueOn?: unknown },
  ports: MilestoneUseCasePorts,
): Promise<Milestone> {
  const milestones = await ports.milestones.list(input.projectId);
  const milestone = milestones.find((item) => item.id === input.milestoneId);
  if (!milestone) throw new ApplicationError("milestone_not_found", 404);
  const name =
    input.name === undefined ? storedValue<Name>(milestone.name) : checkName(input.name, milestones, milestone.id);
  const due = input.dueOn === undefined ? milestone.dueOn : checkDate(input.dueOn);
  const now = ports.clock.now();
  if (!(await ports.milestones.update(milestone.id, { name, dueOn: due, updatedAt: now }))) {
    throw new ApplicationError("milestone_name_taken", 409);
  }
  return { ...milestone, name, dueOn: due, updatedAt: now };
}

/**
 * Removes a milestone of the project; its tasks are kept, in no milestone. Nobody changed those tasks, so their
 * history records nothing: the milestone's deletion is the change.
 */
export async function deleteMilestoneUseCase(
  input: { projectId: string; milestoneId: string },
  ports: MilestoneUseCasePorts,
): Promise<void> {
  const milestones = await ports.milestones.list(input.projectId);
  if (!milestones.some((item) => item.id === input.milestoneId)) {
    throw new ApplicationError("milestone_not_found", 404);
  }
  await ports.milestones.deleteAndDetachTasks(input.milestoneId);
}

function checkName(value: unknown, milestones: Milestone[], selfId: string | null): Name {
  if (value === undefined || value === null) throw new ApplicationError("milestone_name_required", 400);
  const name = parseMilestoneName(value, { field: "name" });
  // Tasks name their milestone: two of the same name (case aside) could not be told apart.
  if (milestones.some((item) => item.id !== selfId && nameKey(item.name) === nameKey(name))) {
    throw new ApplicationError("milestone_name_taken", 409);
  }
  return name;
}

/** A real day as YYYY-MM-DD (2026-02-31 is refused), or none: the shared CalendarDate rule. */
function checkDate(value: unknown): CalendarDate | null {
  if (value === undefined || value === null || value === "") return null;
  return parseCalendarDate(value, { field: "dueOn", code: "milestone_due_invalid" });
}
