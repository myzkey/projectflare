import type {
  AccessUser,
  Attachment,
  GitHubEvent,
  GitHubRepository,
  InstalledPlugin,
  Notification,
  NotificationChannel,
  PluginDescriptor,
  Project,
  Task,
  TaskComment,
  TaskDependency,
  TaskStatusDefinition,
  WebhookEndpoint,
  WikiPage,
  WikiRevision,
  Workspace,
} from "@projectflare/admin";
import {
  api,
  detectInitialLocale,
  dictionaries,
  type Locale,
  loadPage,
  localeDirections,
  localeNames,
  supportedLocales,
} from "@projectflare/admin";
import {
  AppShell,
  Avatar,
  Badge,
  BottomNavItem,
  Brand,
  Button,
  Drawer,
  IconButton,
  InlineSelect,
  LoadingScreen,
  NavItem,
  NavMenu,
  NavSection,
  NavSectionAction,
  PageHeader,
  Toast,
  UserCard,
} from "@projectflare/ui";
import { Maximize2, Plus, RadioTower, Sparkles } from "lucide-react";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { enableHistorySync, NuqsAdapter } from "nuqs/adapters/react";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Integrations } from "@/features/integrations/integrations";
import { Overview } from "@/features/overview/overview";
import { Plan } from "@/features/plan/plan";
import { Plugins } from "@/features/plugins/plugins";
import { useProjectSummaries } from "@/features/projects/project-summaries";
import { Projects } from "@/features/projects/projects";
import { TaskDetail } from "@/features/tasks/task-detail";
import { TaskForm, type TaskFormValues } from "@/features/tasks/task-form";
import { Tasks } from "@/features/tasks/tasks";
import { Wiki } from "@/features/wiki/wiki";
import { applyServiceWorkerUpdate, type ServiceWorkerUpdateEvent } from "@/pwa";
import { createTaskClassifier, type TaskFilter, taskFilters } from "@/shared/tasks/task-filters";
import { CreateProjectDialog } from "./create-project-dialog";
import { navigate, parseRoute, useRoute, type View } from "./routes";
import { type AppTab, tabIcon } from "./tab-icon";

/** Pages in the sidebar. The task detail page ("task") is reached from a task, not from the sidebar. */
/** The main pages, also shown in the bottom tab bar on small screens. The rest are in the menu. */
const bottomTabs = ["overview", "tasks", "board", "plan"] as const;
/** Task pages that belong under "Tasks" in the navigation. */
const taskViews = new Set<string>(["task", "newTask", "editTask"]);
const tabs = ["projects", "overview", "tasks", "board", "plan", "wiki", "integrations", "plugins"] as const;
type Tab = AppTab;
const commentPageSize = 20;
const notificationPageSize = 20;

// Lets nuqs notice the path changes made by navigate().
enableHistorySync();

/** Screen state (page, project, open task, filters) lives in the URL so it survives reloads and can be shared. */
export function App() {
  return (
    <NuqsAdapter>
      <AppContent />
    </NuqsAdapter>
  );
}

function AppContent() {
  const [locale, setLocale] = useState<Locale>(() => detectInitialLocale());
  const [me, setMe] = useState<AccessUser | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [taskStatuses, setTaskStatuses] = useState<TaskStatusDefinition[]>([]);
  const [dependencies, setDependencies] = useState<TaskDependency[]>([]);
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [hasMoreComments, setHasMoreComments] = useState(false);
  const [hasMoreNotifications, setHasMoreNotifications] = useState(false);
  const [taskAttachments, setTaskAttachments] = useState<Attachment[]>([]);
  const [wikiPages, setWikiPages] = useState<WikiPage[]>([]);
  const [wikiRevisions, setWikiRevisions] = useState<WikiRevision[]>([]);
  const [wikiAttachments, setWikiAttachments] = useState<Attachment[]>([]);
  const [githubRepos, setGitHubRepos] = useState<GitHubRepository[]>([]);
  const [githubEvents, setGitHubEvents] = useState<GitHubEvent[]>([]);
  const [webhookEndpoints, setWebhookEndpoints] = useState<WebhookEndpoint[]>([]);
  const [notificationChannels, setNotificationChannels] = useState<NotificationChannel[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [pluginCatalog, setPluginCatalog] = useState<PluginDescriptor[]>([]);
  const [installedPlugins, setInstalledPlugins] = useState<InstalledPlugin[]>([]);
  const [pluginRouteResult, setPluginRouteResult] = useState<string | null>(null);
  // The page, project and task are in the path; the rest of the screen state is in the query (nuqs).
  const route = useRoute();
  const tab = route.view;
  const projectId = route.projectId;
  // On the board a task opens in a side drawer (?task=…); elsewhere it has its own page.
  const [peekTaskId, setPeekTaskId] = useQueryState("task", { history: "push" });
  const peeking = tab === "board" && Boolean(peekTaskId);
  const selectedTaskId = route.taskId ?? (peeking ? peekTaskId : null);
  const [selectedWikiPageId, setSelectedWikiPageId] = useQueryState("wiki");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(() => (typeof navigator === "undefined" ? false : !navigator.onLine));
  const [serviceWorkerUpdate, setServiceWorkerUpdate] = useState<ServiceWorkerRegistration | null>(null);

  const selectedTask = tasks.find((task) => task.id === selectedTaskId) ?? tasks[0] ?? null;
  const selectedWikiPage = wikiPages.find((page) => page.id === selectedWikiPageId) ?? wikiPages[0] ?? null;
  const taskDetailOpen = (tab === "task" || peeking) && Boolean(selectedTaskId && selectedTask?.id === selectedTaskId);
  const selectedTaskIdForLoad = taskDetailOpen ? selectedTaskId : null;
  const projectSummaries = useProjectSummaries(projects, tab === "projects", tasks);
  const [taskFilter, setTaskFilter] = useQueryState("filter", parseAsStringLiteral(taskFilters).withDefault("all"));
  const currentProjectId = project?.id ?? projectId;
  const setTab = useCallback(
    (view: View, search?: string) => navigate({ view, projectId: currentProjectId, taskId: null }, { search }),
    [currentProjectId],
  );
  const closeTaskDetail = useCallback(() => setTab("tasks"), [setTab]);
  const closeTaskDrawer = useCallback(() => void setPeekTaskId(null), [setPeekTaskId]);
  const taskClassifier = useMemo(() => createTaskClassifier(taskStatuses), [taskStatuses]);

  function openTask(id: string) {
    navigate({ view: "task", projectId: currentProjectId, taskId: id });
    window.scrollTo({ top: 0 });
  }

  function openTasks(filter: TaskFilter) {
    setTab("tasks", filter === "all" ? "" : `?filter=${filter}`);
  }
  const selectedWikiPageIdForLoad = selectedWikiPage?.id ?? null;
  const messages = dictionaries[locale];
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const closeCreateProject = useCallback(() => setCreateProjectOpen(false), []);

  useEffect(() => {
    void boot();
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = localeDirections[locale];
    localStorage.setItem("projectflare.locale", locale);
  }, [locale]);

  useEffect(() => {
    function handleOnline() {
      setIsOffline(false);
    }

    function handleOffline() {
      setIsOffline(true);
    }

    function handleServiceWorkerUpdate(event: ServiceWorkerUpdateEvent) {
      setServiceWorkerUpdate(event.detail);
    }

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("projectflare:sw-update", handleServiceWorkerUpdate);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("projectflare:sw-update", handleServiceWorkerUpdate);
    };
  }, []);

  useEffect(() => {
    if (!selectedTaskIdForLoad) {
      setComments([]);
      setTaskAttachments([]);
      return;
    }
    const taskId = selectedTaskIdForLoad;
    void Promise.all([
      loadPage((limit, before) => api.comments(taskId, limit, before), commentPageSize),
      api.taskAttachments(taskId),
    ])
      .then(([commentPage, nextAttachments]) => {
        setComments(commentPage.items);
        setHasMoreComments(commentPage.hasMore);
        setTaskAttachments(nextAttachments);
      })
      .catch((caught) => setError(caught instanceof Error ? caught.message : messages.overview.unknown));
  }, [selectedTaskIdForLoad, messages.overview.unknown]);

  useEffect(() => {
    if (!selectedWikiPageIdForLoad) {
      setWikiRevisions([]);
      setWikiAttachments([]);
      return;
    }
    void Promise.all([api.wikiRevisions(selectedWikiPageIdForLoad), api.wikiAttachments(selectedWikiPageIdForLoad)])
      .then(([nextRevisions, nextAttachments]) => {
        setWikiRevisions(nextRevisions);
        setWikiAttachments(nextAttachments);
      })
      .catch((caught) => setError(caught instanceof Error ? caught.message : messages.overview.unknown));
  }, [selectedWikiPageIdForLoad, messages.overview.unknown]);

  async function run(action: () => Promise<void>): Promise<boolean> {
    try {
      setError(null);
      await action();
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : messages.overview.unknown);
      return false;
    }
  }

  async function boot() {
    await run(async () => {
      setLoading(true);
      const [currentUser, workspaces] = await Promise.all([api.me(), api.workspaces()]);
      const firstWorkspace = workspaces[0] ?? null;
      setMe(currentUser);
      setWorkspace(firstWorkspace);
      if (firstWorkspace) {
        const [nextProjects, nextCatalog, nextInstalledPlugins] = await Promise.all([
          api.projects(firstWorkspace.id),
          api.pluginCatalog(),
          api.installedPlugins(firstWorkspace.id),
        ]);
        setProjects(nextProjects);
        setPluginCatalog(nextCatalog);
        setInstalledPlugins(nextInstalledPlugins);
        const firstProject = nextProjects.find((item) => item.id === projectId) ?? nextProjects[0] ?? null;
        setProject(firstProject);
        // "/" (or an unknown project) goes to the project's own address, keeping the page.
        const current = parseRoute(window.location.pathname);
        if (firstProject && current.view !== "projects" && current.projectId !== firstProject.id) {
          navigate({ ...current, projectId: firstProject.id }, { replace: true, search: window.location.search });
        }
        if (firstProject) await refreshProject(firstWorkspace.id, firstProject);
      }
      setLoading(false);
    });
  }

  async function refreshProject(workspaceId = workspace?.id, currentProject = project) {
    if (!workspaceId || !currentProject) return;
    const [
      nextStatuses,
      nextTasks,
      nextDependencies,
      nextWiki,
      nextRepos,
      nextEvents,
      nextEndpoints,
      nextChannels,
      nextNotifications,
    ] = await Promise.all([
      api.taskStatuses(currentProject.id),
      api.tasks(currentProject.id),
      api.projectDependencies(currentProject.id),
      api.wikiPages(currentProject.id),
      api.githubRepositories(workspaceId),
      api.githubEvents(currentProject.id),
      api.webhookEndpoints(currentProject.id),
      api.notificationChannels(currentProject.id),
      loadNotificationPage(currentProject.id),
    ]);

    setTaskStatuses(nextStatuses);
    setTasks(nextTasks);
    setDependencies(nextDependencies);
    setWikiPages(nextWiki);
    setGitHubRepos(nextRepos);
    setGitHubEvents(nextEvents);
    setWebhookEndpoints(nextEndpoints);
    setNotificationChannels(nextChannels);
    setNotifications(nextNotifications.items);
    setHasMoreNotifications(nextNotifications.hasMore);
    void setSelectedWikiPageId((current) => (current && nextWiki.some((page) => page.id === current) ? current : null));
    setInstalledPlugins(await api.installedPlugins(workspaceId));
  }

  function openProject(nextProjectId: string) {
    navigate({ view: "overview", projectId: nextProjectId, taskId: null });
  }

  // Loads the project named in the URL, also when it changes through back/forward navigation.
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshProject and run are recreated every render
  useEffect(() => {
    if (!workspace || !projectId || projectId === project?.id) return;
    const nextProject = projects.find((item) => item.id === projectId);
    if (!nextProject) return;
    setProject(nextProject);
    void run(async () => refreshProject(workspace.id, nextProject));
  }, [projectId, projects, workspace, project?.id]);

  async function createProject(event: FormEvent<HTMLFormElement>): Promise<boolean> {
    event.preventDefault();
    if (!workspace) return false;
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form).entries());
    return run(async () => {
      await api.createProject(workspace.id, body);
      form.reset();
      const nextProjects = await api.projects(workspace.id);
      setProjects(nextProjects);
      const nextProject = nextProjects.at(-1) ?? nextProjects[0] ?? null;
      setProject(nextProject);
      if (nextProject) {
        await refreshProject(workspace.id, nextProject);
        navigate({ view: "overview", projectId: nextProject.id, taskId: null });
      }
    });
  }

  /** Creates a task, or updates `existing`, then shows its detail page. */
  async function submitTask(values: TaskFormValues, existing: Task | null) {
    if (!project) return;
    const projectIdForTask = project.id;
    await run(async () => {
      const saved = existing
        ? await api.updateTask(existing.id, values)
        : await api.createTask(projectIdForTask, values);
      await refreshProject();
      navigate(
        { view: "task", projectId: projectIdForTask, taskId: existing?.id ?? saved.id },
        { replace: Boolean(existing) },
      );
    });
  }

  async function saveTask(task: Task, patch: Partial<Task>) {
    // Show the change right away (e.g. a card dropped on another board column); roll back if saving fails.
    const previous = tasks;
    setTasks((current) => current.map((item) => (item.id === task.id ? { ...item, ...patch } : item)));
    const saved = await run(async () => {
      await api.updateTask(task.id, patch);
      await refreshProject();
    });
    if (!saved) setTasks(previous);
  }

  async function createTaskStatus(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!project) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    await run(async () => {
      await api.createTaskStatus(project.id, {
        name: data.get("name"),
        color: data.get("color"),
        isDone: data.get("isDone") === "on",
        isArchived: data.get("isArchived") === "on",
      });
      form.reset();
      await refreshProject();
    });
  }

  async function saveTaskStatus(status: TaskStatusDefinition, patch: Partial<TaskStatusDefinition>) {
    if (!project) return;
    await run(async () => {
      await api.updateTaskStatus(project.id, status.id, patch);
      await refreshProject();
    });
  }

  async function createComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTask) return;
    const form = event.currentTarget;
    const body = String(new FormData(form).get("body") || "");
    await run(async () => {
      await api.createComment(selectedTask.id, body);
      form.reset();
      const [commentPage, notificationPage] = await Promise.all([
        loadPage((limit, before) => api.comments(selectedTask.id, limit, before), commentPageSize),
        project ? loadNotificationPage(project.id) : Promise.resolve(null),
      ]);
      setComments(commentPage.items);
      setHasMoreComments(commentPage.hasMore);
      if (notificationPage) {
        setNotifications(notificationPage.items);
        setHasMoreNotifications(notificationPage.hasMore);
      }
    });
  }

  async function loadMoreComments() {
    if (!selectedTask) return;
    const taskId = selectedTask.id;
    await run(async () => {
      const page = await loadPage(
        (limit, before) => api.comments(taskId, limit, before),
        commentPageSize,
        comments.at(-1),
      );
      setComments((current) => appendUnique(current, page.items));
      setHasMoreComments(page.hasMore);
    });
  }

  function loadNotificationPage(projectId: string, after?: Notification | null) {
    return loadPage((limit, before) => api.notifications(projectId, limit, before), notificationPageSize, after);
  }

  async function loadMoreNotifications() {
    if (!project) return;
    const projectId = project.id;
    await run(async () => {
      const page = await loadNotificationPage(projectId, notifications.at(-1));
      setNotifications((current) => appendUnique(current, page.items));
      setHasMoreNotifications(page.hasMore);
    });
  }

  async function uploadTaskAttachmentFiles(files: File[]): Promise<string[]> {
    if (!selectedTask) return [];
    try {
      setError(null);
      const uploaded: Attachment[] = [];
      for (const file of files) {
        const data = new FormData();
        data.set("file", file);
        uploaded.push(await api.uploadTaskAttachment(selectedTask.id, data));
      }
      setTaskAttachments(await api.taskAttachments(selectedTask.id));
      return uploaded.map((attachment) => attachment.markdown);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : messages.overview.unknown);
      return [];
    }
  }

  async function createDependency(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    if (!data.task_id || !data.dependsOnTaskId) return;
    if (data.task_id === data.dependsOnTaskId) {
      setError(messages.plan.sameTask);
      return;
    }
    await run(async () => {
      await api.createDependency(String(data.task_id), String(data.dependsOnTaskId));
      await refreshProject();
    });
  }

  async function saveWiki(event: FormEvent<HTMLFormElement>, pageId: string | null): Promise<boolean> {
    event.preventDefault();
    if (!project) return false;
    const body = Object.fromEntries(new FormData(event.currentTarget).entries());
    return run(async () => {
      const saved = await api.saveWikiPage(project.id, pageId, body);
      await setSelectedWikiPageId(saved.id);
      await refreshProject();
    });
  }

  async function uploadWikiAttachmentFiles(files: File[]): Promise<string[]> {
    if (!selectedWikiPage) return [];
    try {
      setError(null);
      const uploaded: Attachment[] = [];
      for (const file of files) {
        const data = new FormData();
        data.set("file", file);
        uploaded.push(await api.uploadWikiAttachment(selectedWikiPage.id, data));
      }
      setWikiAttachments(await api.wikiAttachments(selectedWikiPage.id));
      setNotice(uploaded.at(-1)?.markdown ?? null);
      return uploaded.map((attachment) => attachment.markdown);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : messages.overview.unknown);
      return [];
    }
  }

  async function createGitHubRepository(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace || !project) return;
    const form = event.currentTarget;
    const body = { ...Object.fromEntries(new FormData(form).entries()), project_id: project.id };
    await run(async () => {
      await api.createGitHubRepository(workspace.id, body);
      form.reset();
      await refreshProject();
    });
  }

  async function createWebhookEndpoint(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!project) return;
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form).entries());
    await run(async () => {
      const endpoint = await api.createWebhookEndpoint(project.id, body);
      setNotice(
        messages.integrations.newToken(
          endpoint.token ?? messages.integrations.hidden,
          endpoint.endpoint_url ?? `/api/webhooks/generic/${endpoint.id}`,
        ),
      );
      form.reset();
      await refreshProject();
    });
  }

  async function createNotificationChannel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!project) return;
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form).entries());
    await run(async () => {
      await api.createNotificationChannel(project.id, body);
      form.reset();
      await refreshProject();
    });
  }

  async function installPlugin(plugin: PluginDescriptor) {
    if (!workspace) return;
    await run(async () => {
      await api.installPlugin(workspace.id, {
        plugin_id: plugin.id,
        approved_capabilities: plugin.capabilities,
      });
      setInstalledPlugins(await api.installedPlugins(workspace.id));
    });
  }

  async function setPluginEnabled(plugin: InstalledPlugin, enabled: boolean) {
    if (!workspace) return;
    await run(async () => {
      await api.setPluginEnabled(workspace.id, plugin.plugin_id, enabled);
      setInstalledPlugins(await api.installedPlugins(workspace.id));
    });
  }

  async function invokePluginStatus(plugin: InstalledPlugin) {
    if (!workspace) return;
    await run(async () => {
      const result = await api.invokePluginRoute(workspace.id, plugin.plugin_id, "status", {
        projectId: project?.id ?? null,
        requestedAt: new Date().toISOString(),
      });
      setPluginRouteResult(JSON.stringify(result, null, 2));
    });
  }

  if (loading) {
    return <LoadingScreen label={messages.loading} />;
  }

  return (
    <>
      <AppShell
        menuLabel={messages.menu}
        closeMenuLabel={messages.closeMenu}
        location={`${tab}:${projectId ?? ""}:${selectedTaskId ?? ""}`}
        bottomNav={bottomTabs.map((item) => (
          <BottomNavItem
            key={item}
            icon={tabIcon(item)}
            label={messages.tabs[item]}
            active={tab === item || (taskViews.has(tab) && item === "tasks")}
            onClick={() => setTab(item)}
          />
        ))}
        brand={<Brand name="ProjectFlare" tagline={workspace?.name ?? messages.noWorkspace} />}
        nav={
          <NavMenu label="Primary">
            {tabs.map((item) => (
              <NavItem
                key={item}
                icon={tabIcon(item)}
                label={messages.tabs[item]}
                active={tab === item || (taskViews.has(tab) && item === "tasks")}
                onClick={() => setTab(item)}
              />
            ))}
          </NavMenu>
        }
        sections={
          <NavSection
            title={messages.tabs.projects}
            action={
              <NavSectionAction
                label={messages.overview.newProject}
                icon={<Plus />}
                onClick={() => setCreateProjectOpen(true)}
              />
            }
          >
            {projects.map((item) => (
              <NavItem
                key={item.id}
                icon={<Avatar name={item.name} size="sm" />}
                label={item.name}
                active={tab !== "projects" && item.id === project?.id}
                onClick={() => openProject(item.id)}
              />
            ))}
          </NavSection>
        }
        footer={<UserCard caption={messages.signedIn} name={me?.name} detail={me?.email} />}
      >
        <PageHeader
          title={tab === "projects" ? messages.projects.title : (project?.name ?? messages.createProjectTitle)}
          leading={tab !== "projects" && project ? <Avatar name={project.name} /> : undefined}
          actions={
            <>
              <InlineSelect
                label={messages.language.label}
                value={locale}
                onChange={(event) => setLocale(event.currentTarget.value as Locale)}
              >
                {supportedLocales.map((localeOption) => (
                  <option key={localeOption} value={localeOption}>
                    {localeNames[localeOption]}
                  </option>
                ))}
              </InlineSelect>
              <Badge size="md" icon={<Sparkles />}>
                {project?.github_repository_url ? messages.githubLinked : messages.ready}
              </Badge>
              <IconButton
                label={messages.overview.refresh}
                icon={<RadioTower />}
                onClick={() => void run(async () => refreshProject())}
              />
              <Button icon={<Plus />} disabled={!project} onClick={() => setTab("newTask")}>
                {messages.overview.newTask}
              </Button>
            </>
          }
        />

        {isOffline && (
          <Toast tone="warning" live={true}>
            {messages.pwa.offline}
          </Toast>
        )}

        {serviceWorkerUpdate && (
          <Toast
            live={true}
            action={{ label: messages.pwa.updateNow, onClick: () => applyServiceWorkerUpdate(serviceWorkerUpdate) }}
          >
            {messages.pwa.updateAvailable}
          </Toast>
        )}

        {(error || notice) && (
          <Toast
            tone={error ? "error" : "success"}
            action={{ label: messages.dismiss, onClick: () => (error ? setError(null) : setNotice(null)) }}
          >
            {error ?? notice}
          </Toast>
        )}

        {tab === "projects" && (
          <Projects
            projects={projects}
            currentProjectId={project?.id ?? null}
            summaries={projectSummaries}
            onOpenProject={openProject}
            onCreateProject={() => setCreateProjectOpen(true)}
            messages={messages}
            locale={locale}
          />
        )}

        {tab === "overview" && (
          <Overview
            tasks={tasks}
            statuses={taskStatuses}
            notifications={notifications}
            hasMoreNotifications={hasMoreNotifications}
            onLoadMoreNotifications={loadMoreNotifications}
            onOpenTask={openTask}
            onOpenTasks={openTasks}
            onSaveTask={saveTask}
            messages={messages}
            locale={locale}
          />
        )}

        {(tab === "newTask" || tab === "editTask") && (
          <TaskForm
            task={tab === "editTask" ? (tasks.find((task) => task.id === selectedTaskId) ?? null) : null}
            tasks={tasks}
            statuses={taskStatuses}
            onSubmit={(values) =>
              submitTask(values, tab === "editTask" ? (tasks.find((task) => task.id === selectedTaskId) ?? null) : null)
            }
            onCancel={() => window.history.back()}
            messages={messages}
          />
        )}

        {tab === "task" && (
          <TaskDetail
            task={taskDetailOpen ? selectedTask : null}
            tasks={tasks}
            statuses={taskStatuses}
            dueState={taskClassifier.dueState}
            comments={comments}
            attachments={taskAttachments}
            onBack={closeTaskDetail}
            onEdit={() => navigate({ view: "editTask", projectId: currentProjectId, taskId: selectedTaskId })}
            onAddSubtask={() =>
              navigate(
                { view: "newTask", projectId: currentProjectId, taskId: null },
                { search: `?parent=${selectedTaskId}` },
              )
            }
            onOpenTask={openTask}
            onSaveTask={saveTask}
            onCreateComment={createComment}
            hasMoreComments={hasMoreComments}
            onLoadMoreComments={loadMoreComments}
            onUploadAttachmentFiles={uploadTaskAttachmentFiles}
            messages={messages}
            locale={locale}
          />
        )}

        {(tab === "tasks" || tab === "board") && (
          <Tasks
            key={tab}
            view={tab === "tasks" ? "list" : "board"}
            tasks={tasks}
            statuses={taskStatuses}
            highlightedTask={taskDetailOpen ? selectedTask : null}
            filter={taskFilter}
            onFilterChange={setTaskFilter}
            onOpenTask={(id) => (tab === "board" ? void setPeekTaskId(id) : openTask(id))}
            onSaveTask={saveTask}
            onCreateStatus={createTaskStatus}
            onSaveStatus={saveTaskStatus}
            messages={messages}
            locale={locale}
          />
        )}
        {tab === "plan" && (
          <Plan
            tasks={tasks}
            statuses={taskStatuses}
            dependencies={dependencies}
            onCreateDependency={createDependency}
            onSaveTask={saveTask}
            onOpenTask={openTask}
            messages={messages}
            locale={locale}
          />
        )}
        {tab === "wiki" && (
          <Wiki
            pages={wikiPages}
            selectedPage={selectedWikiPage}
            revisions={wikiRevisions}
            attachments={wikiAttachments}
            onSelectPage={setSelectedWikiPageId}
            onSaveWiki={saveWiki}
            onUploadAttachmentFiles={uploadWikiAttachmentFiles}
            messages={messages}
            locale={locale}
          />
        )}
        {tab === "integrations" && project && workspace && (
          <Integrations
            project={project}
            workspace={workspace}
            githubRepos={githubRepos}
            githubEvents={githubEvents}
            webhookEndpoints={webhookEndpoints}
            notificationChannels={notificationChannels}
            notifications={notifications}
            hasMoreNotifications={hasMoreNotifications}
            onLoadMoreNotifications={loadMoreNotifications}
            onCreateGitHubRepository={createGitHubRepository}
            onCreateWebhookEndpoint={createWebhookEndpoint}
            onCreateNotificationChannel={createNotificationChannel}
            messages={messages}
            locale={locale}
          />
        )}
        {tab === "plugins" && workspace && (
          <Plugins
            catalog={pluginCatalog}
            installed={installedPlugins}
            routeResult={pluginRouteResult}
            onInstall={installPlugin}
            onSetEnabled={setPluginEnabled}
            onInvokeStatus={invokePluginStatus}
            messages={messages}
            locale={locale}
          />
        )}
        <Drawer
          open={peeking && taskDetailOpen}
          onClose={closeTaskDrawer}
          title={selectedTask?.title ?? ""}
          closeLabel={messages.dismiss}
          actions={
            <Button
              variant="ghost"
              size="sm"
              icon={<Maximize2 />}
              compactLabel={true}
              onClick={() => selectedTaskId && openTask(selectedTaskId)}
            >
              {messages.overview.openPage}
            </Button>
          }
        >
          <TaskDetail
            layout="drawer"
            task={selectedTask}
            tasks={tasks}
            statuses={taskStatuses}
            dueState={taskClassifier.dueState}
            comments={comments}
            attachments={taskAttachments}
            onBack={() => void setPeekTaskId(null)}
            onEdit={() => navigate({ view: "editTask", projectId: currentProjectId, taskId: selectedTaskId })}
            onAddSubtask={() =>
              navigate(
                { view: "newTask", projectId: currentProjectId, taskId: null },
                { search: `?parent=${selectedTaskId}` },
              )
            }
            onOpenTask={(id) => void setPeekTaskId(id)}
            onSaveTask={saveTask}
            onCreateComment={createComment}
            hasMoreComments={hasMoreComments}
            onLoadMoreComments={loadMoreComments}
            onUploadAttachmentFiles={uploadTaskAttachmentFiles}
            messages={messages}
            locale={locale}
          />
        </Drawer>
      </AppShell>

      <CreateProjectDialog
        open={createProjectOpen}
        onClose={closeCreateProject}
        onCreateProject={createProject}
        messages={messages}
      />
    </>
  );
}

function appendUnique<T extends { id: string }>(current: T[], next: T[]) {
  const seen = new Set(current.map((item) => item.id));
  return [...current, ...next.filter((item) => !seen.has(item.id))];
}
