import {
  Button,
  Dialog,
  EmptyState,
  Field,
  Form,
  IconButton,
  Inline,
  Input,
  ItemList,
  ItemRow,
  Stack,
  Text,
  Textarea,
} from "@projectflare/ui";
import { Link2, Plus, X } from "lucide-react";
import { useState } from "react";
import { useLinkAiActivityTask } from "@/entities/ai-activity";
import { useCurrentProject, usePermissions } from "@/entities/project";
import { useSaveTask, useTasks } from "@/entities/task";
import type { AiActivity, AiLinkedTask } from "@/shared/api";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { notify } from "@/shared/lib";
import { navigate } from "@/shared/routing";
import { aiActivityNs } from "../i18n";

/** How many matching tasks the link dialog lists. */
const shownTasks = 20;

/** "PF-12 Title", or the title alone while the project has no key. */
function useTaskName() {
  const project = useCurrentProject();
  return (task: { number?: number | null; title: string }) =>
    project?.key && task.number !== null && task.number !== undefined
      ? `${project.key}-${task.number} ${task.title}`
      : task.title;
}

/**
 * The tasks an activity is linked to, each opening the task, and for the project's editors the ways to link another,
 * remove a link, or make a task from the activity (#99). A link changes nothing of the task.
 */
export function ActivityTaskLinks({ projectId, activity }: { projectId: string; activity: AiActivity }) {
  const { t } = useAppTranslation(aiActivityNs);
  const { canEdit } = usePermissions(projectId);
  const name = useTaskName();
  const link = useLinkAiActivityTask(projectId);
  const [dialog, setDialog] = useState<"link" | "create" | null>(null);
  const linked = activity.tasks ?? [];
  if (!linked.length && !canEdit) return null;
  return (
    <Stack gap="xs">
      {linked.length > 0 && (
        <Inline gap="xs" wrap={true}>
          <Text size="sm" tone="subtle">
            {t("linkedTasks")}
          </Text>
          {linked.map((task) => (
            <Inline key={task.id} gap="xs">
              <Button variant="ghost" size="sm" onClick={() => navigate({ view: "task", projectId, taskId: task.id })}>
                {name(task)}
              </Button>
              {canEdit && (
                <IconButton
                  size="sm"
                  variant="ghost"
                  icon={<X />}
                  label={t("unlinkTask", { task: name(task) })}
                  disabled={link.isPending}
                  onClick={() =>
                    link.mutate(
                      { activityId: activity.id, taskId: task.id, unlink: true },
                      { onError: (error) => notify.error(error) },
                    )
                  }
                />
              )}
            </Inline>
          ))}
        </Inline>
      )}
      {canEdit && (
        <Inline gap="xs" wrap={true}>
          <Button variant="ghost" size="sm" icon={<Link2 />} onClick={() => setDialog("link")}>
            {t("linkTask")}
          </Button>
          <Button variant="ghost" size="sm" icon={<Plus />} onClick={() => setDialog("create")}>
            {t("createTask")}
          </Button>
        </Inline>
      )}
      {dialog === "link" && (
        <LinkTaskDialog projectId={projectId} activity={activity} linked={linked} onClose={() => setDialog(null)} />
      )}
      {dialog === "create" && (
        <CreateTaskDialog projectId={projectId} activity={activity} onClose={() => setDialog(null)} />
      )}
    </Stack>
  );
}

/** Finds a task of the project by its key or title, and links it. */
function LinkTaskDialog(props: { projectId: string; activity: AiActivity; linked: AiLinkedTask[]; onClose(): void }) {
  const { t } = useAppTranslation(aiActivityNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { tasks } = useTasks(props.projectId);
  const name = useTaskName();
  const link = useLinkAiActivityTask(props.projectId);
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase();
  const taken = new Set(props.linked.map((task) => task.id));
  const matching = tasks
    .filter((task) => !taken.has(task.id) && (!words || name(task).toLowerCase().includes(words)))
    .slice(0, shownTasks);
  return (
    <Dialog open={true} onClose={props.onClose} title={t("linkTaskTitle")} closeLabel={commonT("dismiss")}>
      <Stack gap="sm">
        <Field label={t("searchTasks")}>
          <Input value={query} onChange={(event) => setQuery(event.currentTarget.value)} />
        </Field>
        {matching.length ? (
          <ItemList label={t("matchingTasks")}>
            {matching.map((task) => (
              <ItemRow
                key={task.id}
                title={name(task)}
                actions={
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={link.isPending}
                    aria-label={t("linkThisTask", { task: name(task) })}
                    onClick={() =>
                      link.mutate(
                        { activityId: props.activity.id, taskId: task.id },
                        {
                          onSuccess: () => {
                            notify.success(t("linked"));
                            props.onClose();
                          },
                          onError: (error) => notify.error(error),
                        },
                      )
                    }
                  >
                    {t("link")}
                  </Button>
                }
              />
            ))}
          </ItemList>
        ) : (
          <EmptyState>{t("noMatchingTasks")}</EmptyState>
        )}
      </Stack>
    </Dialog>
  );
}

/**
 * Makes a task from an activity, only when asked: its title and summary filled in to check and change, then the
 * project's own task creation, then the link. The dialog closes once the task is made, so a second click cannot make
 * it twice; a link that fails after that leaves the task, and says so.
 */
function CreateTaskDialog(props: { projectId: string; activity: AiActivity; onClose(): void }) {
  const { t } = useAppTranslation(aiActivityNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const save = useSaveTask(props.projectId);
  const link = useLinkAiActivityTask(props.projectId);
  const { activity } = props;
  const [title, setTitle] = useState(activity.title);
  const [description, setDescription] = useState(
    [activity.summary, activity.outcome ? `${t("outcome")}: ${activity.outcome}` : null].filter(Boolean).join("\n\n"),
  );
  return (
    <Dialog open={true} onClose={props.onClose} title={t("createTaskTitle")} closeLabel={commonT("dismiss")}>
      <Form
        aria-label={t("createTaskTitle")}
        onSubmit={(event) => {
          event.preventDefault();
          if (!title.trim() || save.isPending) return;
          save.mutate(
            { taskId: null, values: { title: title.trim(), description: description.trim() || null } },
            {
              onSuccess: (task) => {
                // The dialog closes now, so the task cannot be made twice; the link's outcome is told from the
                // promise, which settles after the dialog is gone (mutate's own callbacks would not run then).
                props.onClose();
                link.mutateAsync({ activityId: activity.id, taskId: task.id }).then(
                  () => notify.success(t("taskCreated")),
                  () => notify.error(t("taskCreatedNotLinked")),
                );
              },
              onError: (error) => notify.error(error),
            },
          );
        }}
      >
        <Text size="sm" tone="subtle">
          {t("createTaskHelp")}
        </Text>
        <Field label={t("taskTitle")}>
          <Input value={title} onChange={(event) => setTitle(event.currentTarget.value)} />
        </Field>
        <Field label={t("taskDescription")}>
          <Textarea value={description} rows={6} onChange={(event) => setDescription(event.currentTarget.value)} />
        </Field>
        <Inline gap="sm" justify="end">
          <Button variant="secondary" onClick={props.onClose}>
            {commonT("cancel")}
          </Button>
          <Button type="submit" disabled={save.isPending || !title.trim()}>
            {t("createAndLink")}
          </Button>
        </Inline>
      </Form>
    </Dialog>
  );
}
