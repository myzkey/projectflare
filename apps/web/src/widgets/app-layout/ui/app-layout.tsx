import {
  AppShell,
  Avatar,
  BottomNavItem,
  Brand,
  Button,
  NavItem,
  NavMenu,
  PageHeader,
  Stack,
  Switcher,
  Toast,
  UserCard,
} from "@projectflare/ui";
import { GanttChartSquare, ListTodo, Plus } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { projectNs, useCurrentProject, usePermissions, useProjects, useSession } from "@/entities/project";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { notify, useNotice } from "@/shared/lib";
import { applyServiceWorkerUpdate, type ServiceWorkerUpdateEvent } from "@/shared/lib/pwa";
import { type NavigationView, navigate, navigationViews, useRoute } from "@/shared/routing";
import { layoutNs } from "../i18n";
import { NavIcon } from "./nav-icon";

/** The main pages, also shown in the bottom tab bar on small screens. The rest are in the menu. */
const bottomViews = ["overview", "tasks", "board", "plan"] as const satisfies readonly NavigationView[];
/** Task pages that belong under "Tasks" in the navigation. */
const taskViews = new Set<string>(["task", "newTask", "editTask"]);

function useConnectivity() {
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && !navigator.onLine);
  const [update, setUpdate] = useState<ServiceWorkerRegistration | null>(null);
  useEffect(() => {
    const online = () => setOffline(false);
    const offlineHandler = () => setOffline(true);
    const updateHandler = (event: ServiceWorkerUpdateEvent) => setUpdate(event.detail);
    window.addEventListener("online", online);
    window.addEventListener("offline", offlineHandler);
    window.addEventListener("projectflare:sw-update", updateHandler);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offlineHandler);
      window.removeEventListener("projectflare:sw-update", updateHandler);
    };
  }, []);
  return { offline, update };
}

/** The primary button at the end of the page header. Each page picks its own; most have none. */
export type HeaderAction = "newTask";

/**
 * The frame of every page: navigation, the project header, and messages.
 * `headerAction` is the page's main action in the header (none by default).
 */
export function AppLayout({ headerAction, children }: { headerAction?: HeaderAction; children: ReactNode }) {
  const { t } = useAppTranslation(layoutNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { t: projectT } = useAppTranslation(projectNs);
  const route = useRoute();
  const { me, workspace } = useSession();
  const { projects } = useProjects();
  const project = useCurrentProject();
  const notice = useNotice();
  const { offline, update } = useConnectivity();
  const projectId = project?.id ?? route.projectId;
  const permissions = usePermissions(projectId);
  // Integrations hold secrets and settings: project admins only. The rest of the project is open to its members.
  // The organization settings are not about the project: they sit at the bottom, next to the signed-in person.
  const visibleViews = navigationViews.filter(
    (view) => view !== "settings" && (view !== "integrations" || permissions.canManage),
  );
  const isActive = (view: NavigationView) => route.view === view || (taskViews.has(route.view) && view === "tasks");
  // Pages outside a project (organization, personal settings, a new project): the project switcher shows none, and
  // the project's pages are not offered, so it is clear the page belongs to the organization.
  const organizationPage = route.view === "settings" || route.view === "member";
  const pageOutsideProject =
    organizationPage ||
    route.view === "myTasks" ||
    route.view === "roadmap" ||
    route.view === "account" ||
    route.view === "newProject";
  const go = (view: NavigationView) => navigate({ view, projectId, taskId: null });

  return (
    <>
      <AppShell
        menuLabel={commonT("menu")}
        closeMenuLabel={commonT("closeMenu")}
        collapseLabel={t("collapseSidebar")}
        expandLabel={t("expandSidebar")}
        location={`${route.view}:${route.projectId ?? ""}:${route.taskId ?? ""}`}
        bottomNav={
          !pageOutsideProject &&
          bottomViews.map((view) => (
            <BottomNavItem
              key={view}
              icon={<NavIcon view={view} />}
              label={t(`nav.${view}`)}
              active={isActive(view)}
              onClick={() => go(view)}
            />
          ))
        }
        brand={<Brand name="ProjectFlare" tagline={workspace?.name ?? t("noWorkspace")} />}
        switcher={
          <Stack gap="sm">
            {/* Across every project: above the project switcher, as it is not about one project. */}
            <NavMenu label="Workspace">
              <NavItem
                icon={<ListTodo />}
                label={t("nav.myTasks")}
                active={route.view === "myTasks"}
                onClick={() => navigate({ view: "myTasks", projectId, taskId: null })}
              />
              <NavItem
                icon={<GanttChartSquare />}
                label={t("nav.roadmap")}
                active={route.view === "roadmap"}
                onClick={() => navigate({ view: "roadmap", projectId, taskId: null })}
              />
            </NavMenu>
            <Switcher
              label={t("nav.projects")}
              items={projects}
              currentId={pageOutsideProject ? null : (project?.id ?? null)}
              placeholder={t("selectProject")}
              searchLabel={t("searchProjects")}
              emptyLabel={t("noMatchingProjects")}
              onSelect={(id) => navigate({ view: "overview", projectId: id, taskId: null })}
              action={
                permissions.isWorkspaceAdmin
                  ? { label: projectT("new"), onClick: () => navigate({ view: "newProject", projectId, taskId: null }) }
                  : undefined
              }
            />
          </Stack>
        }
        nav={
          !pageOutsideProject && (
            <NavMenu label="Primary">
              {visibleViews.map((view) => (
                <NavItem
                  key={view}
                  icon={<NavIcon view={view} />}
                  label={t(`nav.${view}`)}
                  active={isActive(view)}
                  onClick={() => go(view)}
                />
              ))}
            </NavMenu>
          )
        }
        footer={
          <Stack gap="sm">
            <NavMenu label="Organization">
              <NavItem
                icon={<NavIcon view="settings" />}
                label={t("nav.settings")}
                active={organizationPage}
                onClick={() => go("settings")}
              />
            </NavMenu>
            <UserCard
              caption={t("signedIn")}
              name={me?.name}
              detail={me?.email}
              label={t("account")}
              active={route.view === "account"}
              onClick={() => navigate({ view: "account", projectId, taskId: null })}
            />
          </Stack>
        }
      >
        <PageHeader
          title={
            route.view === "account"
              ? t("account")
              : route.view === "myTasks"
                ? t("nav.myTasks")
                : route.view === "roadmap"
                  ? t("nav.roadmap")
                  : route.view === "newProject"
                    ? projectT("new")
                    : organizationPage
                      ? (workspace?.name ?? t("nav.settings"))
                      : (project?.name ?? t("noProject"))
          }
          leading={
            pageOutsideProject && !organizationPage ? undefined : organizationPage && workspace ? (
              <Avatar name={workspace.name} />
            ) : project ? (
              <Avatar name={project.name} />
            ) : undefined
          }
          actions={
            headerAction === "newTask" &&
            permissions.canEdit &&
            !pageOutsideProject && (
              <Button
                icon={<Plus />}
                disabled={!project}
                onClick={() => navigate({ view: "newTask", projectId, taskId: null })}
              >
                {t("newTask")}
              </Button>
            )
          }
        />

        {offline && (
          <Toast tone="warning" live={true}>
            {t("pwa.offline")}
          </Toast>
        )}
        {update && (
          <Toast live={true} action={{ label: t("pwa.updateNow"), onClick: () => applyServiceWorkerUpdate(update) }}>
            {t("pwa.updateAvailable")}
          </Toast>
        )}
        {notice && (
          <Toast
            key={notice.id}
            tone={notice.tone}
            action={{ label: commonT("dismiss"), onClick: () => notify.clear() }}
          >
            {notice.text || commonT("unknown")}
          </Toast>
        )}

        {children}
      </AppShell>
    </>
  );
}
