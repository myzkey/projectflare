import { BookOpenText, GitBranch, LayoutDashboard, PlugZap, RadioTower } from "lucide-react";

export type AppTab = "overview" | "plan" | "wiki" | "integrations" | "plugins";

export function tabIcon(tab: AppTab) {
  if (tab === "overview") return <LayoutDashboard />;
  if (tab === "plan") return <GitBranch />;
  if (tab === "wiki") return <BookOpenText />;
  if (tab === "integrations") return <RadioTower />;
  return <PlugZap />;
}
