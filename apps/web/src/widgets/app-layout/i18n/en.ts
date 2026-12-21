import type { TranslationOf } from "@/shared/i18n";
import type { layoutJa } from "./ja";

export const layoutEn = {
  account: "Personal settings",
  signedIn: "Signed in",
  noWorkspace: "No workspace",
  noProject: "Create a project",
  selectProject: "Select a project",
  searchProjects: "Search projects",
  noMatchingProjects: "No matching projects",
  search: "Search or jump to",
  behind: "Behind",
  onTrack: "On track",
  newTask: "New task",
  collapseSidebar: "Collapse sidebar",
  expandSidebar: "Expand sidebar",
  nav: {
    inbox: "Inbox",
    roadmap: "Roadmap",
    myTasks: "My tasks",
    projects: "Projects",
    overview: "Overview",
    tasks: "Tasks",
    board: "Board",
    plan: "Gantt",
    wiki: "Wiki",
    integrations: "Integrations",
    plugins: "Plugins",
    members: "Members",
    settings: "Organization",
  },
  pwa: {
    offline: "Offline. Live data will refresh after reconnecting.",
    updateAvailable: "A new version is available.",
    updateNow: "Update",
  },
} as const satisfies TranslationOf<typeof layoutJa>;
