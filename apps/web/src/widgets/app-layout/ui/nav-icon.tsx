import {
  BookOpenText,
  Bot,
  ChartColumn,
  CalendarDays,
  Columns3,
  GanttChart,
  LayoutDashboard,
  ListChecks,
  Settings,
  SlidersHorizontal,
} from "lucide-react";
import type { NavigationView } from "@/shared/routing";

const icons: Record<NavigationView, typeof LayoutDashboard> = {
  overview: LayoutDashboard,
  tasks: ListChecks,
  board: Columns3,
  calendar: CalendarDays,
  plan: GanttChart,
  report: ChartColumn,
  wiki: BookOpenText,
  aiActivity: Bot,
  projectSettings: SlidersHorizontal,
  settings: Settings,
};

export function NavIcon({ view }: { view: NavigationView }) {
  const Icon = icons[view];
  return <Icon />;
}
