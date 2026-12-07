import type { TranslationOf } from "@/shared/i18n";
import type { layoutJa } from "./ja";

export const layoutEn = {
  account: "Personal settings",
  signedIn: "Signed in",
  noWorkspace: "No workspace",
  githubLinked: "GitHub linked",
  ready: "Ready",
  noProject: "Create a project",
  newTask: "New task",
  collapseSidebar: "Collapse sidebar",
  expandSidebar: "Expand sidebar",
  nav: {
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
