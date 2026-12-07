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
import { useState } from "react";
import { projectNs, useProjectSummaries, useProjects } from "@/entities/project";
import { taskNs } from "@/entities/task";
import { CreateProjectDialog } from "@/features/create-project";
import type { Project } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { formatShortDate } from "@/shared/lib";
import { navigate } from "@/shared/routing";

const projectStatuses = ["active", "paused", "archived", "completed"] as const;
const isKnownStatus = (status: string): status is (typeof projectStatuses)[number] =>
  (projectStatuses as readonly string[]).includes(status);

/** Every project of the workspace with its progress; the last opened one is marked as current. */
export function ProjectsPage(props: { currentProjectId: string | null }) {
  const { t, locale } = useAppTranslation(projectNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { projects } = useProjects();
  const summaries = useProjectSummaries(projects);
  const [createOpen, setCreateOpen] = useState(false);

  const period = (project: Project) => {
    if (!project.starts_on && !project.due_on) return t("noPeriod");
    const start = project.starts_on ? formatShortDate(project.starts_on, locale) : "";
    const end = project.due_on ? formatShortDate(project.due_on, locale) : "";
    return `${start} – ${end}`;
  };

  return (
    <Panel
      icon={<FolderKanban />}
      title={t("title")}
      meta={t("count", { count: projects.length })}
      actions={
        <Button size="sm" variant="secondary" icon={<Plus />} onClick={() => setCreateOpen(true)}>
          {t("new")}
        </Button>
      }
    >
      {projects.length ? (
        <CardGrid>
          {projects.map((project) => {
            const summary = summaries[project.id];
            const current = project.id === props.currentProjectId;
            return (
              <Card key={project.id} tone={current ? "selected" : "default"}>
                <CardHeader
                  leading={<Avatar name={project.name} />}
                  title={project.name}
                  onClick={() => navigate({ view: "overview", projectId: project.id, taskId: null })}
                  trailing={
                    current ? (
                      <Badge tone="brand">{t("current")}</Badge>
                    ) : (
                      <Badge>{isKnownStatus(project.status) ? t(`status.${project.status}`) : project.status}</Badge>
                    )
                  }
                />
                <Text as="p" tone="muted" truncate={true}>
                  {project.description || t("fallbackDescription")}
                </Text>
                <ProgressBar
                  width="full"
                  value={summary?.progress ?? 0}
                  caption={summary ? t("taskSummary", { done: summary.done, total: summary.total }) : "—"}
                />
                <Inline gap="md" wrap={true}>
                  <MetaItem icon={<CalendarRange />}>{period(project)}</MetaItem>
                  <MetaItem icon={<ListTodo />}>{t("openTasks", { count: summary?.open ?? 0 })}</MetaItem>
                  {summary && summary.overdue > 0 && (
                    <MetaItem icon={<Flame />}>
                      <Text size="xs" tone="danger" weight="medium">
                        {t("overdueTasks", { count: summary.overdue })}
                      </Text>
                    </MetaItem>
                  )}
                </Inline>
              </Card>
            );
          })}
        </CardGrid>
      ) : (
        <EmptyState>{taskT("empty")}</EmptyState>
      )}
      <CreateProjectDialog open={createOpen} onClose={() => setCreateOpen(false)} />
    </Panel>
  );
}
