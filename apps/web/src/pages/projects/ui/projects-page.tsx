import { ActionRow, Badge, EmptyState, LinkCard, ProjectList, ProjectRow, Stack } from "@projectflare/ui";
import { GanttChartSquare, Plus } from "lucide-react";
import { projectColor, projectNs, usePermissions, useProjects } from "@/entities/project";
import { useAppTranslation } from "@/shared/i18n";
import { navigate } from "@/shared/routing";
import { useProjectFigures } from "@/widgets/app-layout";
import { projectsPageNs } from "../i18n";

/**
 * Every project with its open tasks and whether it is behind, after the roadmap (the "Projects" tab on phones,
 * where there is no sidebar). Admins can start a new project from the end of the list.
 */
export function ProjectsPage() {
  const { t } = useAppTranslation(projectsPageNs);
  const { t: projectT } = useAppTranslation(projectNs);
  const { projects } = useProjects();
  const permissions = usePermissions(null);
  const figures = useProjectFigures();

  return (
    <Stack gap="lg">
      <LinkCard
        icon={<GanttChartSquare />}
        title={t("roadmap")}
        description={t("roadmapDescription", { count: projects.length })}
        onClick={() => navigate({ view: "roadmap", projectId: null, taskId: null })}
      />
      <ProjectList title={t("all")} count={projects.length}>
        {projects.map((project) => {
          const figure = figures.get(project.id);
          return (
            <ProjectRow
              key={project.id}
              name={project.name}
              color={projectColor(project.id)}
              meta={t("open", { count: figure?.open ?? 0 })}
              status={
                figure?.overdue ? (
                  <Badge tone="danger">{t("behind")}</Badge>
                ) : (
                  <Badge tone="success">{t("onTrack")}</Badge>
                )
              }
              onClick={() => navigate({ view: "overview", projectId: project.id, taskId: null })}
            />
          );
        })}
        {permissions.isWorkspaceAdmin && (
          <ActionRow
            icon={<Plus />}
            label={projectT("new")}
            onClick={() => navigate({ view: "newProject", projectId: null, taskId: null })}
          />
        )}
      </ProjectList>
      {!projects.length && <EmptyState>{t("empty")}</EmptyState>}
    </Stack>
  );
}
