import {
  BookOpenText,
  Columns3,
  FolderKanban,
  GanttChart,
  LayoutDashboard,
  ListChecks,
  PlugZap,
  RadioTower,
} from "lucide-react";

export type AppTab = "projects" | "overview" | "tasks" | "board" | "plan" | "wiki" | "integrations" | "plugins";

export function tabIcon(tab: AppTab) {
  if (tab === "projects") return <FolderKanban />;
  if (tab === "overview") return <LayoutDashboard />;
  if (tab === "tasks") return <ListChecks />;
  if (tab === "board") return <Columns3 />;
  if (tab === "plan") return <GanttChart />;
  if (tab === "wiki") return <BookOpenText />;
  if (tab === "integrations") return <RadioTower />;
  return <PlugZap />;
}
