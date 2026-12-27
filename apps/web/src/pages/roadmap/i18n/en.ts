import type { TranslationOf } from "@/shared/i18n";
import type { roadmapJa } from "./ja";

export const roadmapEn = {
  title: "Roadmap",
  expandAll: "Expand all",
  collapseAll: "Collapse all",
  projectCount: "{{count}} projects",
  projectCount_one: "{{count}} project",
  noProjects: "No projects to show.",
  truncated: "Some tasks are not shown, as there are too many.",
  unscheduled: "No dates",
  archivedCount: "{{count}} archived",
  archivedCount_one: "{{count}} archived",
  columns: {
    project: "Project",
    state: "Status",
    progress: "Progress",
  },
  state: {
    done: "Done",
    late: "Late",
    atRisk: "At risk",
    notStarted: "Not started",
    onTrack: "On track",
  },
  legend: {
    label: "Legend",
    progress: "Progress",
    milestone: "Milestone",
  },
} as const satisfies TranslationOf<typeof roadmapJa>;
