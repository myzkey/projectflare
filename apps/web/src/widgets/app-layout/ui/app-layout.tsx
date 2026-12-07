import {
  AppShell,
  Avatar,
  Badge,
  BottomNavItem,
  Brand,
  Button,
  IconButton,
  NavItem,
  NavMenu,
  NavSection,
  NavSectionAction,
  PageHeader,
  Toast,
  UserCard,
} from "@projectflare/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, RadioTower, Sparkles } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { projectNs, useCurrentProject, usePermissions, useProjects, useSession } from "@/entities/project";
import { projectKey } from "@/entities/task";
import { CreateProjectDialog } from "@/features/create-project";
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

/** The frame of every page: navigation, the project header, and messages. */
export function AppLayout({ children }: { children: ReactNode }) {
  const { t } = useAppTranslation(layoutNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { t: projectT } = useAppTranslation(projectNs);
  const route = useRoute();
  const { me, workspace } = useSession();
  const { projects } = useProjects();
  const project = useCurrentProject();
  const queryClient = useQueryClient();
  const notice = useNotice();
  const { offline, update } = useConnectivity();
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const projectId = project?.id ?? route.projectId;
  const permissions = usePermissions(projectId);
  // Integrations hold secrets and settings: project admins only. The rest of the project is open to its members.
  const visibleViews = navigationViews.filter((view) => view !== "integrations" || permissions.canManage);
  const isActive = (view: NavigationView) => route.view === view || (taskViews.has(route.view) && view === "tasks");
  const go = (view: NavigationView) => navigate({ view, projectId, taskId: null });

  return (
    <>
      <AppShell
        menuLabel={commonT("menu")}
        closeMenuLabel={commonT("closeMenu")}
        collapseLabel={t("collapseSidebar")}
        expandLabel={t("expandSidebar")}
        location={`${route.view}:${route.projectId ?? ""}:${route.taskId ?? ""}`}
        bottomNav={bottomViews.map((view) => (
          <BottomNavItem
            key={view}
            icon={<NavIcon view={view} />}
            label={t(`nav.${view}`)}
            active={isActive(view)}
            onClick={() => go(view)}
          />
        ))}
        brand={<Brand name="ProjectFlare" tagline={workspace?.name ?? t("noWorkspace")} />}
        nav={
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
        }
        sections={
          <NavSection
            title={t("nav.projects")}
            action={
              permissions.isWorkspaceAdmin && (
                <NavSectionAction label={projectT("new")} icon={<Plus />} onClick={() => setCreateProjectOpen(true)} />
              )
            }
          >
            {projects.map((item) => (
              <NavItem
                key={item.id}
                icon={<Avatar name={item.name} size="sm" />}
                label={item.name}
                active={!["projects", "settings", "account"].includes(route.view) && item.id === project?.id}
                onClick={() => navigate({ view: "overview", projectId: item.id, taskId: null })}
              />
            ))}
          </NavSection>
        }
        footer={
          <UserCard
            caption={t("signedIn")}
            name={me?.name}
            detail={me?.email}
            label={t("account")}
            active={route.view === "account"}
            onClick={() => navigate({ view: "account", projectId, taskId: null })}
          />
        }
      >
        <PageHeader
          title={
            route.view === "projects"
              ? projectT("title")
              : route.view === "account"
                ? t("account")
                : route.view === "settings"
                  ? (workspace?.name ?? t("nav.settings"))
                  : (project?.name ?? t("noProject"))
          }
          leading={
            route.view === "account" ? undefined : route.view === "settings" && workspace ? (
              <Avatar name={workspace.name} />
            ) : route.view !== "projects" && project ? (
              <Avatar name={project.name} />
            ) : undefined
          }
          actions={
            <>
              <Badge size="md" icon={<Sparkles />}>
                {project?.github_repository_url ? t("githubLinked") : t("ready")}
              </Badge>
              <IconButton
                label={commonT("refresh")}
                icon={<RadioTower />}
                onClick={() => void queryClient.invalidateQueries({ queryKey: projectKey(projectId) })}
              />
              {permissions.canEdit && (
                <Button
                  icon={<Plus />}
                  disabled={!project}
                  onClick={() => navigate({ view: "newTask", projectId, taskId: null })}
                >
                  {t("newTask")}
                </Button>
              )}
            </>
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

      <CreateProjectDialog open={createProjectOpen} onClose={() => setCreateProjectOpen(false)} />
    </>
  );
}
