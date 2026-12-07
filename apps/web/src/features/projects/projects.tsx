import type { Locale, Messages, Project } from "@projectflare/admin";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardGrid,
  CardHeader,
  EmptyState,
  Inline,
  MetaItem,
  Panel,
  ProgressBar,
  Text,
} from "@projectflare/ui";
import { CalendarRange, Flame, FolderKanban, ListTodo, Plus } from "lucide-react";
import { formatShortDate } from "@/shared/format-date";
import type { ProjectSummary } from "./project-summaries";

export function Projects(props: {
  projects: Project[];
  currentProjectId: string | null;
  summaries: Record<string, ProjectSummary>;
  onOpenProject(id: string): void;
  onCreateProject(): void;
  messages: Messages;
  locale: Locale;
}) {
  const period = (project: Project) => {
    if (!project.starts_on && !project.due_on) return props.messages.projects.noPeriod;
    const start = project.starts_on ? formatShortDate(project.starts_on, props.locale) : "";
    const end = project.due_on ? formatShortDate(project.due_on, props.locale) : "";
    return `${start} – ${end}`;
  };

  return (
    <Panel
      icon={<FolderKanban />}
      title={props.messages.projects.title}
      meta={props.messages.projects.count(props.projects.length)}
      actions={
        <Button size="sm" variant="secondary" icon={<Plus />} onClick={props.onCreateProject}>
          {props.messages.overview.newProject}
        </Button>
      }
    >
      {props.projects.length ? (
        <CardGrid>
          {props.projects.map((project) => {
            const summary = props.summaries[project.id];
            const current = project.id === props.currentProjectId;
            return (
              <Card key={project.id} tone={current ? "selected" : "default"}>
                <CardHeader
                  leading={<Avatar name={project.name} />}
                  title={project.name}
                  onClick={() => props.onOpenProject(project.id)}
                  trailing={
                    current ? (
                      <Badge tone="brand">{props.messages.projects.current}</Badge>
                    ) : (
                      <Badge>{props.messages.projects.status[project.status] ?? project.status}</Badge>
                    )
                  }
                />
                <Text as="p" tone="muted" truncate={true}>
                  {project.description || props.messages.projectFallback}
                </Text>
                <ProgressBar
                  width="full"
                  value={summary?.progress ?? 0}
                  caption={summary ? props.messages.projects.taskSummary(summary.done, summary.total) : "—"}
                />
                <Inline gap="md" wrap={true}>
                  <MetaItem icon={<CalendarRange />}>{period(project)}</MetaItem>
                  <MetaItem icon={<ListTodo />}>{props.messages.projects.openTasks(summary?.open ?? 0)}</MetaItem>
                  {summary && summary.overdue > 0 && (
                    <MetaItem icon={<Flame />}>
                      <Text size="xs" tone="danger" weight="medium">
                        {props.messages.projects.overdueTasks(summary.overdue)}
                      </Text>
                    </MetaItem>
                  )}
                </Inline>
              </Card>
            );
          })}
        </CardGrid>
      ) : (
        <EmptyState>{props.messages.overview.emptyStatus}</EmptyState>
      )}
    </Panel>
  );
}
