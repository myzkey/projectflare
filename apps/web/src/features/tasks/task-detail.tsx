import type { Attachment, Locale, Messages, Task, TaskComment, TaskStatusDefinition } from "@projectflare/admin";
import {
  Badge,
  Button,
  ChipList,
  EmptyState,
  FileButton,
  Form,
  Heading,
  IconButton,
  Inline,
  insertMarkdownSnippet,
  ListItem,
  MarkdownEditor,
  MarkdownView,
  Panel,
  ProgressBar,
  PropertyGrid,
  Stack,
  StickyBar,
  Text,
  TextButton,
} from "@projectflare/ui";
import { ArrowLeft, Image, ListTree, MessageSquare, Paperclip, Pencil, Plus, Send } from "lucide-react";
import type { FormEvent } from "react";
import { AttachmentGrid } from "@/shared/attachments/attachment-grid";
import { formatDate, formatShortDate } from "@/shared/format-date";
import type { DueState } from "@/shared/tasks/task-filters";
import { CommentBody } from "./comment-body";
import { DueDate } from "./due-date";
import { PrioritySelect } from "./priority-select";
import { StatusSelect } from "./status-select";

/**
 * One task, laid out like an issue page: its labels, dates and status on top, then the title,
 * the description with a sheet of properties, subtasks, comments and media.
 * The comment box stays at the bottom while scrolling.
 */
export function TaskDetail(props: {
  task: Task | null;
  tasks: Task[];
  statuses: TaskStatusDefinition[];
  dueState(task: Task): DueState;
  comments: TaskComment[];
  attachments: Attachment[];
  /** page: the task's own page, with a back button; drawer: inside the side drawer, which shows the title. */
  layout?: "page" | "drawer";
  onBack(): void;
  onEdit(): void;
  onAddSubtask(): void;
  onOpenTask(id: string): void;
  onSaveTask(task: Task, patch: Partial<Task>): Promise<void>;
  onCreateComment(event: FormEvent<HTMLFormElement>): Promise<void>;
  hasMoreComments: boolean;
  onLoadMoreComments(): Promise<void>;
  onUploadAttachmentFiles(files: File[]): Promise<string[]>;
  messages: Messages;
  locale: Locale;
}) {
  const m = props.messages.overview;
  const page = props.layout !== "drawer";
  const back = page && (
    <div>
      <Button variant="ghost" size="sm" icon={<ArrowLeft />} onClick={props.onBack}>
        {m.backToTasks}
      </Button>
    </div>
  );
  const task = props.task;
  if (!task) {
    return (
      <Stack gap="md">
        {back}
        <EmptyState>{m.taskNotFound}</EmptyState>
      </Stack>
    );
  }

  const parent = props.tasks.find((candidate) => candidate.id === task.parent_task_id) ?? null;
  const children = props.tasks.filter((candidate) => candidate.parent_task_id === task.id);
  const date = (value: string | null) => (value ? formatShortDate(value, props.locale) : "—");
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
              {`${m.startDate} ${date(task.starts_on)}`}
            </Text>
            <Inline gap="xs">
              <Text size="sm" tone="muted">
                {m.columnDue}
              </Text>
              <DueDate value={task.due_on} state={props.dueState(task)} locale={props.locale} />
            </Inline>
            <StatusSelect
              key={`${task.id}-${task.status}`}
              task={task}
              statuses={props.statuses}
              onSaveTask={props.onSaveTask}
              messages={props.messages}
            />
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
          <Button variant="secondary" size="sm" icon={<Pencil />} onClick={props.onEdit}>
            {m.edit}
          </Button>
        </Inline>
      </Stack>

      <Panel title={m.details}>
        {task.description?.trim() ? (
          <MarkdownView markdown={task.description} />
        ) : (
          <Text as="p" tone="muted">
            {m.noDescription}
          </Text>
        )}
        {task.tags.length > 0 && <ChipList items={task.tags.map((tag) => `#${tag}`)} />}
        <PropertyGrid
          items={[
            {
              label: m.columnPriority,
              value: (
                <PrioritySelect
                  key={`${task.id}-${task.priority}`}
                  task={task}
                  onSaveTask={props.onSaveTask}
                  messages={props.messages}
                />
              ),
            },
            { label: m.assignee, value: task.assignee_name || "—" },
            { label: m.category, value: task.category_name || "—" },
            { label: m.milestone, value: task.milestone_name || "—" },
            { label: m.columnProgress, value: <ProgressBar value={task.progress} width="full" /> },
            {
              label: m.parentTask,
              value: parent ? <TextButton onClick={() => props.onOpenTask(parent.id)}>{parent.title}</TextButton> : "—",
            },
          ]}
        />
      </Panel>

      <Panel
        icon={<ListTree />}
        title={m.subtasks}
        meta={String(children.length)}
        actions={
          <Button variant="secondary" size="sm" icon={<Plus />} onClick={props.onAddSubtask}>
            {m.addSubtask}
          </Button>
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
                  <DueDate value={child.due_on} state={props.dueState(child)} locale={props.locale} />
                </Inline>
              </Inline>
            ))}
          </Stack>
        ) : (
          <Text size="sm" tone="muted">
            {m.noSubtasks}
          </Text>
        )}
      </Panel>

      <Panel icon={<MessageSquare />} title={m.comments} meta={m.commentCount(props.comments.length)}>
        <Stack gap="sm">
          {props.comments.length ? (
            props.comments.map((comment) => (
              <ListItem
                key={comment.id}
                title={comment.author_name || m.unknown}
                meta={formatDate(comment.created_at, props.locale)}
              >
                <CommentBody body={comment.body} moreLabel={m.expandComment} lessLabel={m.collapseComment} />
              </ListItem>
            ))
          ) : (
            <Text as="p" tone="muted">
              {m.emptyComments}
            </Text>
          )}
          {props.hasMoreComments && (
            <TextButton onClick={() => void props.onLoadMoreComments()}>{m.showMoreComments}</TextButton>
          )}
        </Stack>
        <StickyBar aboveBottomNav={page}>
          <Form layout="row" onSubmit={(event) => void props.onCreateComment(event)}>
            <FileButton
              label={m.attachMedia}
              icon={<Paperclip />}
              accept="image/*,video/*"
              onFiles={async (files) => {
                for (const snippet of await props.onUploadAttachmentFiles(files))
                  insertMarkdownSnippet("body", snippet);
              }}
            />
            <MarkdownEditor
              name="body"
              placeholder={m.writeComment}
              ariaLabel={m.writeComment}
              size="sm"
              onUploadFiles={props.onUploadAttachmentFiles}
            />
            <IconButton type="submit" variant="primary" label={m.sendComment} icon={<Send />} />
          </Form>
        </StickyBar>
      </Panel>

      {props.attachments.length > 0 && (
        <Panel icon={<Image />} title={m.attachments} meta={String(props.attachments.length)}>
          <AttachmentGrid
            attachments={props.attachments}
            emptyLabel={m.emptyMedia}
            insertTarget="body"
            insertLabel={m.insertMedia}
          />
        </Panel>
      )}
    </Stack>
  );
}
