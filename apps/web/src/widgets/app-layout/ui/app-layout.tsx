import {
  AppShell,
  Avatar,
  Badge,
  BottomNavItem,
  Brand,
  Button,
  HeaderTab,
  NavItem,
  NavMenu,
  NavSection,
  NavSectionAction,
  PageHeader,
  ProjectHeader,
  SearchButton,
  Toast,
  UserCard,
} from "@projectflare/ui";
import { GanttChartSquare, Inbox, ListTodo, Plus } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import {
  projectColor,
  projectNs,
  useCurrentProject,
  usePermissions,
  useProjects,
  useSession,
} from "@/entities/project";
import { useUnreadNotificationCount } from "@/entities/inbox";
import { useWorkspaceTasks } from "@/entities/task";
import { CommandPalette } from "@/features/command-palette";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { notify, useNotice } from "@/shared/lib";
import { applyServiceWorkerUpdate, type ServiceWorkerUpdateEvent } from "@/shared/lib/pwa";
import { formatLongDate } from "@/shared/lib";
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

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

/** ⌘K / Ctrl+K opens the command palette, from anywhere. */
function usePaletteShortcut(open: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        open();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);
}

/**
 * The frame of every page. The sidebar holds search, the pages across projects (my tasks, roadmap, inbox) and the
 * projects; a project's pages are tabs in its header across the top. `headerAction` is the page's main action.
 */
export function AppLayout({ headerAction, children }: { headerAction?: HeaderAction; children: ReactNode }) {
  const { t, locale } = useAppTranslation(layoutNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { t: projectT } = useAppTranslation(projectNs);
  const route = useRoute();
  const { me, workspace } = useSession();
  const { projects } = useProjects();
  const project = useCurrentProject();
  const notice = useNotice();
  const { offline, update } = useConnectivity();
  const [paletteOpen, setPaletteOpen] = useState(false);
  usePaletteShortcut(() => setPaletteOpen(true));
  const projectId = project?.id ?? route.projectId;
  const permissions = usePermissions(projectId);
  // Open tasks across the projects: counts in the sidebar, and whether a project is behind.
  const workspaceId = workspace?.id ?? null;
  const { tasks: openTasks } = useWorkspaceTasks(workspaceId, { assignee: "any", status: "open", limit: 1000 });
  const { tasks: myOpenTasks } = useWorkspaceTasks(workspaceId, { assignee: "me", status: "open" });
  const unread = useUnreadNotificationCount(workspaceId);
  const openByProject = useMemo(() => {
    const counts = new Map<string, { open: number; overdue: number }>();
    const now = today();
    for (const task of openTasks) {
      const count = counts.get(task.project_id) ?? { open: 0, overdue: 0 };
      count.open++;
      if (task.due_on && task.due_on.slice(0, 10) < now) count.overdue++;
      counts.set(task.project_id, count);
    }
    return counts;
  }, [openTasks]);
  // Integrations hold secrets and settings: project admins only. The rest of the project is open to its members.
  // The organization settings are not about the project: they sit at the bottom, next to the signed-in person.
  const projectViews = navigationViews.filter(
    (view) => view !== "settings" && (view !== "integrations" || permissions.canManage),
  );
  const isActive = (view: NavigationView) => route.view === view || (taskViews.has(route.view) && view === "tasks");
  // Pages outside a project (organization, personal settings, a new project, the pages across projects): no
  // project is current, and its header and tabs are not shown.
  const organizationPage = route.view === "settings" || route.view === "member";
  const pageOutsideProject =
    organizationPage ||
    route.view === "myTasks" ||
    route.view === "roadmap" ||
    route.view === "inbox" ||
    route.view === "account" ||
    route.view === "newProject";
  const go = (view: NavigationView) => navigate({ view, projectId, taskId: null });
  const behind = project ? (openByProject.get(project.id)?.overdue ?? 0) > 0 : false;

  const newTaskButton = headerAction === "newTask" && permissions.canEdit && (
    <Button icon={<Plus />} disabled={!project} onClick={() => navigate({ view: "newTask", projectId, taskId: null })}>
      {t("newTask")}
    </Button>
  );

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
          <SearchButton label={t("search")} shortcut={isMac ? "⌘K" : "Ctrl K"} onClick={() => setPaletteOpen(true)} />
        }
        nav={
          <NavMenu label="Workspace">
            <NavItem
              icon={<ListTodo />}
              label={t("nav.myTasks")}
              count={myOpenTasks.length}
              active={route.view === "myTasks"}
              onClick={() => navigate({ view: "myTasks", projectId, taskId: null })}
            />
            <NavItem
              icon={<GanttChartSquare />}
              label={t("nav.roadmap")}
              active={route.view === "roadmap"}
              onClick={() => navigate({ view: "roadmap", projectId, taskId: null })}
            />
            <NavItem
              icon={<Inbox />}
              label={t("nav.inbox")}
              count={unread || undefined}
              active={route.view === "inbox"}
              onClick={() => navigate({ view: "inbox", projectId, taskId: null })}
            />
          </NavMenu>
        }
        sections={
          <NavSection
            title={t("nav.projects")}
            action={
              permissions.isWorkspaceAdmin && (
                <NavSectionAction
                  label={projectT("new")}
                  icon={<Plus />}
                  onClick={() => navigate({ view: "newProject", projectId, taskId: null })}
                />
              )
            }
          >
            <NavMenu label={t("nav.projects")}>
              {projects.map((item) => (
                <NavItem
                  key={item.id}
                  swatch={projectColor(item.id)}
                  label={item.name}
                  count={openByProject.get(item.id)?.open}
                  active={!pageOutsideProject && project?.id === item.id}
                  onClick={() => navigate({ view: "overview", projectId: item.id, taskId: null })}
                />
              ))}
            </NavMenu>
          </NavSection>
        }
        footer={
          <>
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
          </>
        }
        header={
          !pageOutsideProject && (
            <ProjectHeader
              title={project?.name ?? t("noProject")}
              color={project ? projectColor(project.id) : undefined}
              badge={
                project &&
                (behind ? <Badge tone="danger">{t("behind")}</Badge> : <Badge tone="success">{t("onTrack")}</Badge>)
              }
              actions={newTaskButton}
              tabsLabel="Primary"
              tabs={projectViews.map((view) => (
                <HeaderTab
                  key={view}
                  icon={<NavIcon view={view} />}
                  label={t(`nav.${view}`)}
                  active={isActive(view)}
                  onClick={() => go(view)}
                />
              ))}
            />
          )
        }
      >
        {pageOutsideProject && (
          <PageHeader
            title={
              route.view === "account"
                ? t("account")
                : route.view === "myTasks"
                  ? t("nav.myTasks")
                  : route.view === "roadmap"
                    ? t("nav.roadmap")
                    : route.view === "inbox"
                      ? t("nav.inbox")
                      : route.view === "newProject"
                        ? projectT("new")
                        : (workspace?.name ?? t("nav.settings"))
            }
            eyebrow={route.view === "myTasks" ? formatLongDate(today(), locale) : undefined}
            leading={organizationPage && workspace ? <Avatar name={workspace.name} /> : undefined}
          />
        )}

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
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </>
  );
}
