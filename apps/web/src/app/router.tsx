import { LoadingScreen } from "@projectflare/ui";
import { useEffect } from "react";
import { useProjects, useSession } from "@/entities/project";
import { IntegrationsPage } from "@/pages/integrations";
import { OverviewPage } from "@/pages/overview";
import { PlanPage } from "@/pages/plan";
import { PluginsPage } from "@/pages/plugins";
import { ProjectsPage } from "@/pages/projects";
import { TaskFormPage, TaskPage } from "@/pages/task";
import { BoardPage, TasksPage } from "@/pages/tasks";
import { WikiPage } from "@/pages/wiki";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { navigate, useRoute } from "@/shared/routing";
import { AppLayout } from "@/widgets/app-layout";

/** Picks the page from the path. "/" and unknown projects go to the first project, keeping the page. */
export function AppRouter() {
  const { t } = useAppTranslation(commonNs);
  const route = useRoute();
  const session = useSession();
  const { projects, isPending } = useProjects();
  const known = projects.some((project) => project.id === route.projectId);
  const fallback = projects[0] ?? null;

  useEffect(() => {
    if (isPending || route.view === "projects" || known || !fallback) return;
    navigate({ ...route, projectId: fallback.id }, { replace: true, search: window.location.search });
  }, [isPending, route, known, fallback]);

  if (session.isPending || isPending) return <LoadingScreen label={t("loading")} />;

  const projectId = known ? route.projectId : null;
  return (
    <AppLayout>
      {route.view === "projects" && <ProjectsPage currentProjectId={route.projectId ?? fallback?.id ?? null} />}
      {projectId && (
        <>
          {route.view === "overview" && <OverviewPage projectId={projectId} />}
          {route.view === "tasks" && <TasksPage projectId={projectId} />}
          {route.view === "board" && <BoardPage projectId={projectId} />}
          {route.view === "task" && <TaskPage projectId={projectId} taskId={route.taskId} />}
          {route.view === "newTask" && <TaskFormPage projectId={projectId} taskId={null} />}
          {route.view === "editTask" && <TaskFormPage projectId={projectId} taskId={route.taskId} />}
          {route.view === "plan" && <PlanPage projectId={projectId} />}
          {route.view === "wiki" && <WikiPage projectId={projectId} />}
          {route.view === "integrations" && <IntegrationsPage projectId={projectId} />}
          {route.view === "plugins" && <PluginsPage projectId={projectId} />}
        </>
      )}
    </AppLayout>
  );
}
