import { LoadingScreen } from "@projectflare/ui";
import { useEffect } from "react";
import { useCurrentProject, useProjects, useSession } from "@/entities/project";
import { AccountPage } from "@/pages/account";
import { NewProjectPage } from "@/pages/new-project";
import { IntegrationsPage } from "@/pages/integrations";
import { InvitePage, NoAccessPage } from "@/pages/join";
import { MembersPage } from "@/pages/members";
import { OverviewPage } from "@/pages/overview";
import { PlanPage } from "@/pages/plan";
import { PluginsPage } from "@/pages/plugins";
import { SettingsPage } from "@/pages/settings";
import { TaskFormPage, TaskPage } from "@/pages/task";
import { BoardPage, TasksPage } from "@/pages/tasks";
import { WikiPage } from "@/pages/wiki";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { navigate, useRoute } from "@/shared/routing";
import { AppLayout } from "@/widgets/app-layout";

/** Picks the page from the path. "/" and unknown projects go to the project opened last (or the first), keeping the page. */
export function AppRouter() {
  const { t } = useAppTranslation(commonNs);
  const route = useRoute();
  const session = useSession();
  const { projects, isPending } = useProjects();
  const known = projects.some((project) => project.id === route.projectId);
  // The project opened last (or the first one), for "/" and for paths with an unknown project.
  const fallback = useCurrentProject();

  const projectless =
    route.view === "settings" || route.view === "invite" || route.view === "account" || route.view === "newProject";

  useEffect(() => {
    if (isPending || projectless || !fallback) return;
    // An unknown project opens the selected one; a known one gets its canonical path (its slug, not its id).
    if (!known) navigate({ ...route, projectId: fallback.id }, { replace: true, search: window.location.search });
    else navigate(route, { replace: true, search: window.location.search });
  }, [isPending, projectless, route, known, fallback]);

  // The invitation page works before the user is in any organization.
  if (route.view === "invite" && route.token)
    return <InvitePage token={route.token} email={session.me?.email ?? null} />;
  if (session.isPending || isPending) return <LoadingScreen label={t("loading")} />;
  if (session.me && !session.workspace) return <NoAccessPage email={session.me.email} />;

  const projectId = known ? route.projectId : null;
  return (
    <AppLayout>
      {route.view === "settings" && <SettingsPage />}
      {route.view === "account" && <AccountPage />}
      {route.view === "newProject" && <NewProjectPage />}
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
          {route.view === "members" && <MembersPage projectId={projectId} />}
        </>
      )}
    </AppLayout>
  );
}
