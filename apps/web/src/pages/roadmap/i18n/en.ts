import type { TranslationOf } from "@/shared/i18n";
import type { roadmapJa } from "./ja";

export const roadmapEn = {
  title: "Roadmap",
  help: "Every project's time span and progress, side by side. Click a project to show its milestones and tasks.",
  expandAll: "Expand all",
  collapseAll: "Collapse all",
  projectCount: "{{count}} projects",
  noProjects: "No projects to show.",
  truncated: "Some tasks are not shown, as there are too many.",
  unscheduled: "No dates",
} as const satisfies TranslationOf<typeof roadmapJa>;
