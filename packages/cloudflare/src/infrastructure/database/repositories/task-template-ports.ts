import type { TaskTemplateUseCasePorts } from "@projectflare/core/ports/task-templates";
import type { Env } from "../../cloudflare/env";
import { systemClock } from "../../clock";
import { createRecurrenceRepository } from "./recurrence-repository";
import { createTaskTemplateRepository } from "./task-template-repository";

/** The template use cases' ports: the templates, and the recurrences paused when a template is deleted. */
export function createTaskTemplateUseCasePorts(env: Env): TaskTemplateUseCasePorts {
  return {
    templates: createTaskTemplateRepository(env),
    recurrences: createRecurrenceRepository(env),
    ids: { create: () => crypto.randomUUID() },
    clock: systemClock,
  };
}
