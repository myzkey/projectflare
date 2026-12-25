import { TaskCollection } from "./task-collection";

/** The tasks by due date (or start date) in a month or a week; a task opens in a panel over it (?task=). */
export function CalendarPage({ projectId }: { projectId: string | null }) {
  return <TaskCollection projectId={projectId} view="calendar" />;
}
