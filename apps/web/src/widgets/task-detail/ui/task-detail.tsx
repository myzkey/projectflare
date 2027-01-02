import {
  AddLineButton,
  Button,
  DetailSurface,
  DropZone,
  EmptyState,
  FileButton,
  IdButton,
  IdLabel,
  Inline,
  ItemTitle,
  PageColumn,
  Section,
  ShowOn,
  SidePanel,
  Stack,
  Text,
  TextButton,
  Loading,
  Skeleton,
  SkeletonLines,
} from "@projectflare/ui";
import { ArrowLeft, ChevronRight, Link2, Maximize2, Paperclip, Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { AttachmentGrid, attachmentNs, useAttachments, useUploadAttachments } from "@/entities/attachment";
import { usePermissions } from "@/entities/project";
import { TaskMarkdown, taskNs, useLoadTasks, useTasks, useTaskWithDescription } from "@/entities/task";
import { CommentForm, useDropIntoComment } from "@/features/add-comment";
import type { Task } from "@/shared/api";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { useCopyText, usePersonalSetting } from "@/shared/lib";
import { taskDetailNs } from "../i18n";
import { taskLink } from "../model/task-link";
import { listOrder, stepAfterLoading, stepsOf } from "../model/task-steps";
import { useStepBetweenTasks } from "../model/use-step-between-tasks";
import { useTaskFamily } from "../model/use-task-family";
import { useTaskKeys } from "../model/use-task-keys";
import { TaskAiActivities } from "./task-ai-activities";
import { TaskDependencies } from "./task-dependencies";
import { TaskLinks } from "./task-links";
import { TaskMenu } from "./task-menu";
import { TaskProperties } from "./task-properties";
import { TaskSteps } from "./task-steps";
import { TaskTimeline } from "./task-timeline";
import { canHaveSubtasks, TaskSubtasks } from "./task-subtasks";

type TaskDetailProps = {
  projectId: string | null;
  taskId: string | null;
  onEdit(): void;
  onOpenTask(id: string): void;
};

/** Comments and changes in one timeline. */
function TaskActivity({ task }: { task: Task }) {
  const { t } = useAppTranslation(taskDetailNs);
  // Kept for the next task too: one who reads only the conversation keeps reading only that.
  const [hideChanges, setHideChanges] = usePersonalSetting(
    "projectflare.taskDetail.hideChanges",
    (value) => value === true,
  );
  return (
    <Section
      title={t("activity")}
      ruled={true}
      meta={
        <Button variant="ghost" size="sm" aria-pressed={hideChanges} onClick={() => setHideChanges(!hideChanges)}>
          {hideChanges ? t("showAllChanges") : t("hideChanges")}
        </Button>
      }
    >
      <TaskTimeline task={task} hideChanges={hideChanges} />
    </Section>
  );
}

/** Above a subtask's title: the tasks it is inside (its parent, and that one's), each a step back to it. */
function TaskTrail({ task, onOpenTask }: { task: Task; onOpenTask(id: string): void }) {
  const { t } = useAppTranslation(taskDetailNs);
  const { ancestors } = useTaskFamily(task);
  if (!ancestors.length) return null;
  return (
    <nav aria-label={t("parentTasks")}>
      <Inline gap="xs" wrap={true}>
        {ancestors.map((ancestor) => (
          <Inline key={ancestor.id} gap="xs">
            <TextButton onClick={() => onOpenTask(ancestor.id)}>{ancestor.title}</TextButton>
            <Text size="xs" tone="subtle">
              <ChevronRight aria-hidden size={14} />
            </Text>
          </Inline>
        ))}
      </Inline>
    </nav>
  );
}

/** The title, with the tasks it is inside above it (its status is changed in the properties). */
function TaskTitle({ task, size, onOpenTask }: { task: Task; size?: "md" | "lg"; onOpenTask(id: string): void }) {
  return (
    <Stack gap="xs">
      <TaskTrail task={task} onOpenTask={onOpenTask} />
      <ItemTitle size={size}>{task.title}</ItemTitle>
    </Stack>
  );
}

/** The body of a task in the panel: title, its properties, then its sections and activity, each between rules. */
function TaskBody({
  task,
  onOpenTask,
  onEdit,
  descriptionPending,
}: {
  task: Task;
  onOpenTask(id: string): void;
  onEdit(): void;
  descriptionPending: boolean;
}) {
  return (
    <>
      <Stack gap="sm">
        <TaskTitle task={task} onOpenTask={onOpenTask} />
        <Stack gap="xs">
          <TaskProperties task={task} layout="panel" />
        </Stack>
      </Stack>
      <Stack gap="none">
        <TaskSections task={task} onOpenTask={onOpenTask} onEdit={onEdit} descriptionPending={descriptionPending} />
        <TaskActivity task={task} />
      </Stack>
    </>
  );
}

/**
 * Description, attachments, subtasks, links and dependencies, each a ruled section when it has something. Editors
 * get one line of "+ Description + Subtask + …" for the empty ones, before the activity; pressing one opens its
 * section (or the editor for the description and the link).
 */
function TaskSections({
  task,
  onOpenTask,
  onEdit,
  descriptionLine = false,
  descriptionPending = false,
}: {
  task: Task;
  onOpenTask(id: string): void;
  onEdit(): void;
  /** The page asks for a description in a line of its own under the title; the "+" line leaves it out then. */
  descriptionLine?: boolean;
  /** The task's description is still being read (the list has only its start). */
  descriptionPending?: boolean;
}) {
  const { t } = useAppTranslation(taskDetailNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { canEdit } = usePermissions(task.project_id);
  const family = useTaskFamily(task);
  const attachments = useAttachments({ kind: "task", id: task.id });
  const upload = useUploadAttachments({ kind: "task", id: task.id });
  const { waitsFor, blocks } = family;
  const [addingSubtask, setAddingSubtask] = useState(false);
  const [editingDependencies, setEditingDependencies] = useState(false);
  const description = task.description?.trim();
  const loadingDescription = awaitsDescription(task, descriptionPending);
  const hasSubtasks = family.children.length > 0;
  const hasLink = Boolean(task.github_issue_url);

  const empty = canEdit
    ? [
        !description &&
          !loadingDescription &&
          !descriptionLine && { key: "description", label: t("addDescription"), onClick: onEdit },
        !hasSubtasks &&
          !addingSubtask &&
          !family.isPending &&
          canHaveSubtasks(family.ancestors) && {
            key: "subtask",
            label: t("addSubtaskShort"),
            onClick: () => setAddingSubtask(true),
          },
        !waitsFor.length &&
          !blocks.length &&
          !family.isPending && {
            key: "dependency",
            label: t("addDependency"),
            onClick: () => setEditingDependencies(true),
          },
        !hasLink && { key: "link", label: t("addLink"), onClick: onEdit },
      ].filter((item) => item !== false)
    : [];

  return (
    <>
      {description ? (
        <Section ruled={true} title={taskT("field.description")}>
          <TaskMarkdown projectId={task.project_id} markdown={description} />
        </Section>
      ) : (
        loadingDescription && (
          <Section ruled={true} title={taskT("field.description")}>
            <SkeletonLines count={3} />
          </Section>
        )
      )}
      {attachments.length > 0 && (
        <Section ruled={true} title={t("attachments")} note={String(attachments.length)}>
          <AttachmentGrid attachments={attachments} />
        </Section>
      )}
      <TaskSubtasks
        task={task}
        family={family}
        onOpenTask={onOpenTask}
        adding={addingSubtask}
        onAddingChange={setAddingSubtask}
      />
      <TaskDependencies
        task={task}
        family={family}
        onOpenTask={onOpenTask}
        editing={editingDependencies}
        onEditingChange={setEditingDependencies}
      />
      <TaskAiActivities task={task} />
      {hasLink && (
        <Section ruled={true} title={t("links")}>
          <TaskLinks task={task} />
        </Section>
      )}
      {(empty.length > 0 || (canEdit && !attachments.length)) && (
        <Section ruled={true} title={t("add")} hiddenTitle={true}>
          <Inline gap="xs" wrap={true}>
            {empty.map((item) => (
              <Button key={item.key} variant="ghost" size="sm" icon={<Plus />} onClick={item.onClick}>
                {item.label}
              </Button>
            ))}
            {canEdit && !attachments.length && (
              <FileButton
                variant="ghost"
                size="sm"
                icon={<Paperclip />}
                label={t("addAttachment")}
                text={t("addAttachment")}
                onFiles={upload}
              />
            )}
          </Inline>
        </Section>
      )}
    </>
  );
}

/** Whether the task's description is still being read (the list does not say whether it has one). */
function awaitsDescription(task: Task, descriptionPending: boolean) {
  return descriptionPending && !task.description;
}

/**
 * A task on its own page: a line with the way back, its key and the previous and next task; then one surface with
 * the title and the sections on the left, the comment box at their bottom, and the properties past a rule on the
 * right (under the title on smaller screens).
 */
export function TaskDetail(props: TaskDetailProps & { onBack(): void }) {
  const { t } = useAppTranslation(taskDetailNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const copyText = useCopyText();
  const { task, isPending, descriptionPending } = useTaskWithDescription(props.projectId, props.taskId);
  const { tasks, cached } = useTasks(props.projectId, { onlyIfCached: true });
  const loadTasks = useLoadTasks(props.projectId);
  const { canEdit } = usePermissions(props.projectId);
  // The order of the task list as it opens: each task followed by its subtasks. Only with the list in the cache: a
  // task opened by its link reads the list (up to 10,000 tasks) only when J or K asks for the next one.
  const order = cached ? listOrder(tasks) : [];
  const steps = cached
    ? stepsOf(order, task?.id, props.onOpenTask)
    : {
        j: () => void stepAfterLoading(loadTasks, task?.id, "j", props.onOpenTask),
        k: () => void stepAfterLoading(loadTasks, task?.id, "k", props.onOpenTask),
      };
  useTaskKeys(Boolean(task), { e: canEdit ? props.onEdit : undefined, ...steps });
  const back = (
    <Button variant="ghost" size="sm" icon={<ArrowLeft />} aria-label={t("backToTasks")} onClick={props.onBack}>
      {task ? t("tasksCrumb") : t("backToTasks")}
    </Button>
  );
  if (!task && isPending) {
    // The page's own layout, with grey lines where the title, the text and the properties will be.
    return (
      <PageColumn width="detail">
        <div>{back}</div>
        <Loading label={commonT("loadingContent")}>
          <DetailSurface
            asideLabel={t("properties")}
            lead={<Skeleton shape="title" width="2/3" />}
            aside={<SkeletonLines count={5} />}
          >
            <SkeletonLines count={3} />
          </DetailSurface>
        </Loading>
      </PageColumn>
    );
  }
  if (!task) {
    return (
      <PageColumn width="detail">
        <div>{back}</div>
        <EmptyState mascot={true}>{t("notFound")}</EmptyState>
      </PageColumn>
    );
  }
  const description = task.description?.trim();
  const surface = (
    <DetailSurface
      asideLabel={t("properties")}
      lead={
        <Stack gap="xs">
          <TaskTitle task={task} size="lg" onOpenTask={props.onOpenTask} />
          {canEdit && !description && !awaitsDescription(task, descriptionPending) && (
            <AddLineButton onClick={props.onEdit}>{t("addDescriptionLine")}</AddLineButton>
          )}
        </Stack>
      }
      aside={<TaskProperties task={task} layout="page" />}
      // The comment box stays at the bottom of the screen, as in the panel.
      footer={canEdit ? <CommentForm task={task} /> : undefined}
    >
      <TaskSections
        task={task}
        onOpenTask={props.onOpenTask}
        onEdit={props.onEdit}
        descriptionLine={true}
        descriptionPending={descriptionPending}
      />
      <TaskActivity task={task} />
    </DetailSurface>
  );
  return (
    <PageColumn width="detail">
      <Inline justify="between" gap="sm">
        <Inline gap="xs">
          {back}
          {task.task_key && (
            <>
              <Text size="sm" tone="subtle">
                /
              </Text>
              <IdLabel>{task.task_key}</IdLabel>
            </>
          )}
          <TaskSteps order={order} task={task} onOpenTask={props.onOpenTask} />
        </Inline>
        <Inline gap="xs">
          <ShowOn on={["tablet", "desktop"]} inline={true}>
            <Button
              variant="ghost"
              size="sm"
              icon={<Link2 />}
              onClick={() => copyText(taskLink(task), t("linkCopied"))}
            >
              {t("copyLink")}
            </Button>
          </ShowOn>
          <TaskMenu task={task} canEdit={canEdit} onEdit={props.onEdit} />
        </Inline>
      </Inline>
      {canEdit ? <TaskDrop task={task}>{surface}</TaskDrop> : surface}
    </PageColumn>
  );
}

/** Images and videos dropped anywhere on the task's page go into its comment box (and so to the task). */
function TaskDrop({ task, children }: { task: Task; children: ReactNode }) {
  const { t } = useAppTranslation(attachmentNs);
  const drop = useDropIntoComment(task);
  return (
    <DropZone label={t("dropToComment")} onFiles={(files) => void drop(files)}>
      {children}
    </DropZone>
  );
}

/**
 * A task in a panel beside the list or board, named by its title: on top its key (which copies its link), "Open as
 * page" and a menu of the other actions (edit, copy link, copy key); the comment box at the bottom. E edits it.
 */
export function TaskDetailPanel(
  props: TaskDetailProps & {
    onOpenPage(): void;
    onClose(): void;
    /** The tasks in the order the list shows them, for ∧ ∨ (K, J); without it they are left out. */
    order?: readonly string[];
  },
): ReactNode {
  const { t } = useAppTranslation(taskDetailNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const copyText = useCopyText();
  const { task, descriptionPending } = useTaskWithDescription(props.projectId, props.taskId);
  const { canEdit } = usePermissions(props.projectId);
  const step = useStepBetweenTasks(task);
  useTaskKeys(Boolean(task), {
    e: canEdit ? props.onEdit : undefined,
    ...stepsOf(props.order ?? [], task?.id, props.onOpenTask),
  });
  if (!task) return null;
  const copyLink = () => copyText(taskLink(task), t("linkCopied"));
  return (
    <SidePanel
      label={task.title}
      itemKey={task.id}
      step={step}
      eyebrow={
        <>
          {task.task_key && (
            <IdButton label={t("copyLink")} icon={<Link2 aria-hidden />} onClick={copyLink}>
              {task.task_key}
            </IdButton>
          )}
          {props.order && <TaskSteps order={props.order} task={task} onOpenTask={props.onOpenTask} />}
        </>
      }
      closeLabel={commonT("dismiss")}
      onClose={props.onClose}
      actions={
        <>
          <ShowOn on={["tablet", "desktop"]} inline={true}>
            <Button variant="ghost" size="sm" icon={<Maximize2 />} onClick={props.onOpenPage}>
              {t("openPage")}
            </Button>
          </ShowOn>
          <TaskMenu task={task} canEdit={canEdit} onEdit={props.onEdit} onOpenPage={props.onOpenPage} />
        </>
      }
      footer={canEdit ? <CommentForm task={task} /> : undefined}
    >
      <TaskBody
        task={task}
        onOpenTask={props.onOpenTask}
        onEdit={props.onEdit}
        descriptionPending={descriptionPending}
      />
    </SidePanel>
  );
}
