import { EmptyState, LoadingScreen } from "@projectflare/ui";
import { Suspense, useEffect } from "react";
import { isWorkspaceAdmin, useCurrentProject, useProjects, useSession } from "@/entities/project";
import { useOnboarding, WelcomeDialog } from "@/features/onboarding";
import { InboxPage } from "@/pages/inbox";
import { AccessSetupPage, InvitePage, NoAccessPage } from "@/pages/join";
import { MyTasksPage } from "@/pages/my-tasks";
import { OverviewPage } from "@/pages/overview";
import { BoardPage, CalendarPage, TasksPage } from "@/pages/tasks";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { lazyPage, usePrefetchPages } from "@/shared/lib";
import { navigate, parseRoute, useRoute, type View } from "@/shared/routing";
import { AppLayout, type HeaderAction } from "@/widgets/app-layout";

// Pages opened less often load on demand, then all of them once the app is idle (see lazy-page).
const AccountPage = lazyPage(() => import("@/pages/account").then((module) => module.AccountPage));
const NewProjectPage = lazyPage(() => import("@/pages/new-project").then((module) => module.NewProjectPage));
const IntegrationsPage = lazyPage(() => import("@/pages/integrations").then((module) => module.IntegrationsPage));
const MemberPage = lazyPage(() => import("@/pages/member").then((module) => module.MemberPage));
const OnboardingPage = lazyPage(() => import("@/pages/onboarding").then((module) => module.OnboardingPage));
const RoadmapPage = lazyPage(() => import("@/pages/roadmap").then((module) => module.RoadmapPage));
const ProjectSettingsPage = lazyPage(() =>
  import("@/pages/project-settings").then((module) => module.ProjectSettingsPage),
);
const PlanPage = lazyPage(() => import("@/pages/plan").then((module) => module.PlanPage));
const ReportPage = lazyPage(() => import("@/pages/report").then((module) => module.ReportPage));
const PluginsPage = lazyPage(() => import("@/pages/plugins").then((module) => module.PluginsPage));
const ProjectsPage = lazyPage(() => import("@/pages/projects").then((module) => module.ProjectsPage));
const SettingsPage = lazyPage(() => import("@/pages/settings").then((module) => module.SettingsPage));
const AiActivityPage = lazyPage(() => import("@/pages/ai-activity").then((module) => module.AiActivityPage));
const WikiPage = lazyPage(() => import("@/pages/wiki").then((module) => module.WikiPage));
const TaskPage = lazyPage(() => import("@/pages/task").then((module) => module.TaskPage));
const TaskFormPage = lazyPage(() => import("@/pages/task").then((module) => module.TaskFormPage));

/**
 * The main button in each page's header. Task pages offer "New task"; the others have their own actions
 * in the page (the wiki's "New page", the members' "Invite by email") or none, so the header stays empty there.
 */
const headerActions: Partial<Record<View, HeaderAction>> = {
  overview: "newTask",
  tasks: "newTask",
  board: "newTask",
  calendar: "newTask",
  plan: "newTask",
  task: "newTask",
};

/**
 * Picks the page from the path. "/" and unknown projects go to the project opened last (or the first), keeping the
 * page; "/projects" lists them all.
 */
/** Old addresses of what are now tabs of a project's settings. */
const settingsTabViews = new Set<string>(["members", "integrations", "plugins"]);

export function AppRouter() {
  const { t } = useAppTranslation(commonNs);
  const route = useRoute();
  const session = useSession();
  const { projects, isPending } = useProjects();
  const known = projects.some((project) => project.id === route.projectId);
  // The project opened last (or the first one), for "/" and for paths with an unknown project.
  const fallback = useCurrentProject();
  const admin = isWorkspaceAdmin(session.workspace?.my_role);
  const onboarding = useOnboarding(session.workspace?.id ?? null);
  usePrefetchPages();
  // The settings' integrations and plugins tabs load with the settings, not when they are first opened: the tab
  // shows at once.
  const inSettings = route.view === "projectSettings" || settingsTabViews.has(route.view);
  useEffect(() => {
    if (!inSettings) return;
    void IntegrationsPage.preload().catch(() => {});
    void PluginsPage.preload().catch(() => {});
  }, [inSettings]);

  const projectless =
    route.view === "settings" ||
    route.view === "member" ||
    route.view === "myTasks" ||
    route.view === "roadmap" ||
    route.view === "inbox" ||
    route.view === "invite" ||
    route.view === "account" ||
    route.view === "newProject" ||
    route.view === "projects";

  // The project's members, integrations and plugins are tabs of its settings now: an old link opens them there,
  // keeping what else it asked for (an integration's ?section=).
  useEffect(() => {
    if (!settingsTabViews.has(route.view) || !known) return;
    const search = new URLSearchParams(window.location.search);
    search.set("tab", route.view);
    navigate({ ...route, view: "projectSettings" }, { replace: true, search: `?${search}` });
  }, [route, known]);

  useEffect(() => {
    // An old link to a settings tab is moved to the settings by the effect above.
    if (isPending || projectless || !fallback || (settingsTabViews.has(route.view) && known)) return;
    // A page may have moved on in this same commit (its effects run before these: a viewer sent from a task's form
    // to the task), so the path is read again: `route` may already be the one it left.
    const current = parseRoute(window.location.pathname);
    if (current.projectId !== route.projectId) return;
    // An unknown project opens the selected one; a known one gets its canonical path (its slug, not its id).
    if (!known) navigate({ ...current, projectId: fallback.id }, { replace: true, search: window.location.search });
    else navigate(current, { replace: true, search: window.location.search });
  }, [isPending, projectless, route, known, fallback]);

  // The invitation page works before the user is in any organization.
  if (route.view === "invite" && route.token)
    return <InvitePage token={route.token} email={session.me?.email ?? null} />;
  if (session.errorCode === "access_not_configured") return <AccessSetupPage />;
  if (session.isPending || isPending) return <LoadingScreen label={t("loading")} />;
  if (session.me && !session.workspace) return <NoAccessPage email={session.me.email} />;
  // A fresh installation's first owner sets it up before anything else; members are not held up by the check.
  if (admin && onboarding.isPending) return <LoadingScreen label={t("loading")} />;
  if (admin && onboarding.onboarding && !onboarding.onboarding.onboarded)
    return (
      <Suspense fallback={<LoadingScreen label={t("loading")} />}>
        <OnboardingPage />
      </Suspense>
    );

  const projectId = known ? route.projectId : null;
  return (
    <AppLayout headerAction={headerActions[route.view]}>
      <WelcomeDialog />
      {/* A page that has not loaded yet leaves the area empty for that moment (the layout stays). */}
      <Suspense fallback={null}>
        {route.view === "myTasks" && <MyTasksPage />}
        {route.view === "roadmap" && <RoadmapPage />}
        {route.view === "inbox" && <InboxPage />}
        {route.view === "projects" && <ProjectsPage />}
        {route.view === "settings" && <SettingsPage />}
        {route.view === "member" && route.userId && <MemberPage userId={route.userId} />}
        {route.view === "account" && <AccountPage />}
        {route.view === "newProject" && <NewProjectPage />}
        {/* A project the path names that is not theirs, with none of their own to open instead (an unknown one
            opens the selected one): said, instead of an empty page. */}
        {!projectless && route.projectId && !known && !fallback && (
          <EmptyState mascot={true}>{t("apiErrors.project_not_found")}</EmptyState>
        )}
        {projectId && (
          <>
            {route.view === "overview" && <OverviewPage projectId={projectId} />}
            {route.view === "tasks" && <TasksPage projectId={projectId} />}
            {route.view === "board" && <BoardPage projectId={projectId} />}
            {route.view === "calendar" && <CalendarPage projectId={projectId} />}
            {route.view === "task" && <TaskPage projectId={projectId} taskId={route.taskId} />}
            {route.view === "newTask" && <TaskFormPage projectId={projectId} taskId={null} />}
            {route.view === "editTask" && <TaskFormPage projectId={projectId} taskId={route.taskId} />}
            {route.view === "plan" && <PlanPage projectId={projectId} />}
            {route.view === "report" && <ReportPage projectId={projectId} />}
            {route.view === "wiki" && <WikiPage projectId={projectId} />}
            {route.view === "aiActivity" && <AiActivityPage projectId={projectId} />}
            {route.view === "projectSettings" && (
              <ProjectSettingsPage
                projectId={projectId}
                integrations={<IntegrationsPage projectId={projectId} />}
                plugins={<PluginsPage projectId={projectId} />}
              />
            )}
          </>
        )}
      </Suspense>
    </AppLayout>
  );
}
