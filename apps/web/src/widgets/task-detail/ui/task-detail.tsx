import {
  Badge,
  BottomBar,
  Button,
  ChipList,
  EmptyState,
  Heading,
  Inline,
  ListItem,
  MarkdownView,
  Panel,
  ProgressBar,
  PropertyGrid,
  Section,
  Stack,
  Text,
  TextButton,
} from "@projectflare/ui";
import { ArrowLeft, Image, ListTree, MessageSquare, Pencil, Plus } from "lucide-react";
import { AttachmentGrid, attachmentNs, useAttachments } from "@/entities/attachment";
import { CommentBody, commentNs, useComments } from "@/entities/comment";
import { usePermissions } from "@/entities/project";
import { DueDate, taskNs, useTaskClassifier, useTasks } from "@/entities/task";
import { CommentForm } from "@/features/add-comment";
import { PrioritySelect } from "@/features/change-task-priority";
import { StatusSelect } from "@/features/change-task-status";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { formatDate, formatShortDate } from "@/shared/lib";
import { taskDetailNs } from "../i18n";
import { TaskDependenciesPanel } from "./task-dependencies-panel";
import { TaskHistoryPanel } from "./task-history-panel";

/**
 * One task, laid out like an issue page: its labels, dates and status on top, then the title,
 * the description with a sheet of properties and the attached media, subtasks and comments.
 * The comment box is fixed to the bottom of the screen. Editors change status, priority, assignee and due date
 * there (with or without a comment), so the values above are shown, not edited, to keep one place for each.
 */
export function TaskDetail(props: {
  projectId: string | null;
  taskId: string | null;
  /** page: the task's own page, with a back button; drawer: inside the side drawer, which shows the title. */
  layout?: "page" | "drawer";
  onBack(): void;
  onEdit(): void;
  onAddSubtask(): void;
  onOpenTask(id: string): void;
}) {
  const { t, locale } = useAppTranslation(taskDetailNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { t: commentT } = useAppTranslation(commentNs);
  const { t: attachmentT } = useAppTranslation(attachmentNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { tasks, isPending } = useTasks(props.projectId);
  const { dueState } = useTaskClassifier(props.projectId);
  const task = tasks.find((candidate) => candidate.id === props.taskId) ?? null;
  const { canEdit } = usePermissions(props.projectId);
  const { comments, hasMore, loadMore } = useComments(task?.id ?? null);
  const attachments = useAttachments({ kind: "task", id: task?.id ?? null });
  const page = props.layout !== "drawer";

  const back = page && (
    <div>
      <Button variant="ghost" size="sm" icon={<ArrowLeft />} onClick={props.onBack}>
        {t("backToTasks")}
      </Button>
    </div>
  );
  if (!task) {
    return (
      <Stack gap="md">
        {back}
        {!isPending && <EmptyState>{t("notFound")}</EmptyState>}
      </Stack>
    );
  }

  const parent = tasks.find((candidate) => candidate.id === task.parent_task_id) ?? null;
  const children = tasks.filter((candidate) => candidate.parent_task_id === task.id);
  const date = (value: string | null) => (value ? formatShortDate(value, locale) : "—");
  const labels = [task.category_name, task.milestone_name].filter((value): value is string => Boolean(value));

  return (
    <Stack gap="md">
      {back}

      <Stack gap="sm">
        <Inline justify="between" gap="sm" wrap={true}>
          <Inline gap="xs" wrap={true}>
            {labels.map((label) => (
              <Badge key={label}>{label}</Badge>
            ))}
          </Inline>
          <Inline gap="md" wrap={true}>
            <Text size="sm" tone="muted">
              {`${taskT("field.start")} ${date(task.starts_on)}`}
            </Text>
            <Inline gap="xs">
              <Text size="sm" tone="muted">
                {taskT("field.due")}
              </Text>
              <DueDate value={task.due_on} state={dueState(task)} />
            </Inline>
            <StatusSelect task={task} readOnly={true} />
          </Inline>
        </Inline>
        <Inline justify="between" gap="sm">
          {page ? (
            <Heading level={2} size={1}>
              {task.title}
            </Heading>
          ) : (
            <span />
          )}
          {canEdit && (
            <Button variant="secondary" size="sm" icon={<Pencil />} onClick={props.onEdit}>
              {commonT("edit")}
            </Button>
          )}
        </Inline>
      </Stack>

      <Panel title={t("details")}>
        {task.description?.trim() ? (
          <MarkdownView markdown={task.description} />
        ) : (
          <Text as="p" tone="muted">
            {taskT("noDescription")}
          </Text>
        )}
        {task.tags.length > 0 && <ChipList items={task.tags.map((tag) => `#${tag}`)} />}
        <PropertyGrid
          items={[
            { label: taskT("field.priority"), value: <PrioritySelect task={task} readOnly={true} /> },
            { label: taskT("field.assignee"), value: task.assignee_name || "—" },
            { label: taskT("field.category"), value: task.category_name || "—" },
            { label: taskT("field.milestone"), value: task.milestone_name || "—" },
            { label: taskT("field.progress"), value: <ProgressBar value={task.progress} width="full" /> },
            {
              label: taskT("field.parent"),
              value: parent ? <TextButton onClick={() => props.onOpenTask(parent.id)}>{parent.title}</TextButton> : "—",
            },
          ]}
        />
        {attachments.length > 0 && (
          <Section icon={<Image />} title={attachmentT("title")} meta={String(attachments.length)}>
            <AttachmentGrid attachments={attachments} />
          </Section>
        )}
      </Panel>

      <Panel
        icon={<ListTree />}
        title={taskT("subtasks")}
        meta={String(children.length)}
        actions={
          canEdit && (
            <Button variant="secondary" size="sm" icon={<Plus />} onClick={props.onAddSubtask}>
              {t("addSubtask")}
            </Button>
          )
        }
      >
        {children.length ? (
          <Stack gap="sm">
            {children.map((child) => (
              <Inline key={child.id} justify="between" gap="sm">
                <TextButton onClick={() => props.onOpenTask(child.id)}>{child.title}</TextButton>
                <Inline gap="sm">
                  <Text size="xs" tone="muted">
                    {child.assignee_name || "—"}
                  </Text>
                  <DueDate value={child.due_on} state={dueState(child)} />
                </Inline>
              </Inline>
            ))}
          </Stack>
        ) : (
          <Text size="sm" tone="muted">
            {t("noSubtasks")}
          </Text>
        )}
      </Panel>

      <TaskDependenciesPanel task={task} onOpenTask={props.onOpenTask} />

      <Panel icon={<MessageSquare />} title={commentT("title")} meta={commentT("count", { count: comments.length })}>
        <Stack gap="sm">
          {comments.length ? (
            comments.map((comment) => (
              <ListItem
                key={comment.id}
                title={comment.author_name || commonT("unknown")}
                meta={formatDate(comment.created_at, locale)}
              >
                <CommentBody body={comment.body} />
              </ListItem>
            ))
          ) : (
            <Text as="p" tone="muted">
              {commentT("empty")}
            </Text>
          )}
          {hasMore && <TextButton onClick={loadMore}>{commentT("showMore")}</TextButton>}
        </Stack>
      </Panel>
      <TaskHistoryPanel task={task} />
      {/* In the drawer, the drawer's footer holds the comment box (see TaskDrawer). */}
      {page && canEdit && (
        <BottomBar>
          <CommentForm task={task} />
        </BottomBar>
      )}
    </Stack>
  );
}
