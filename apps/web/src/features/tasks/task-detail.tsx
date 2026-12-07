import type { Attachment, Locale, Messages, Task, TaskComment, TaskStatusDefinition } from "@projectflare/admin";
import {
  Button,
  DescriptionList,
  EmptyState,
  Form,
  IconButton,
  Input,
  ListItem,
  MarkdownEditor,
  Panel,
  ProgressBar,
  SplitLayout,
  Stack,
  Text,
  TextButton,
} from "@projectflare/ui";
import { ArrowLeft, FileText, Image, ListTree, MessageSquare, Send, SlidersHorizontal } from "lucide-react";
import type { FormEvent } from "react";
import { AttachmentGrid } from "@/shared/attachments/attachment-grid";
import { formatDate, formatShortDate } from "@/shared/format-date";
import type { DueState } from "@/shared/tasks/task-filters";
import { CommentBody } from "./comment-body";
import { DueDate } from "./due-date";
import { PrioritySelect } from "./priority-select";
import { StatusSelect } from "./status-select";
import { TaskChips } from "./task-chips";

export function TaskDetail(props: {
  task: Task | null;
  tasks: Task[];
  statuses: TaskStatusDefinition[];
  dueState(task: Task): DueState;
  comments: TaskComment[];
  attachments: Attachment[];
  onBack(): void;
  onOpenTask(id: string): void;
  onSaveTask(task: Task, patch: Partial<Task>): Promise<void>;
  onCreateComment(event: FormEvent<HTMLFormElement>): Promise<void>;
  hasMoreComments: boolean;
  onLoadMoreComments(): Promise<void>;
  onUploadAttachment(event: FormEvent<HTMLFormElement>): Promise<void>;
  onUploadAttachmentFiles(files: File[]): Promise<string[]>;
  messages: Messages;
  locale: Locale;
}) {
  const m = props.messages.overview;
  const back = (
    <Button variant="ghost" size="sm" icon={<ArrowLeft />} onClick={props.onBack}>
      {m.backToTasks}
    </Button>
  );
  const task = props.task;
  if (!task) {
    return (
      <Stack gap="md">
        <div>{back}</div>
        <EmptyState>{m.taskNotFound}</EmptyState>
      </Stack>
    );
  }

  const parent = props.tasks.find((candidate) => candidate.id === task.parent_task_id) ?? null;
  const children = props.tasks.filter((candidate) => candidate.parent_task_id === task.id);
  const date = (value: string | null) => (value ? formatShortDate(value, props.locale) : "—");

  return (
    <Stack gap="md">
      <div>{back}</div>
      <SplitLayout
        stickyAside={true}
        aside={
          <Panel icon={<SlidersHorizontal />} title={m.details}>
            <DescriptionList
              items={[
                {
                  label: m.columnStatus,
                  value: (
                    <StatusSelect
                      key={`${task.id}-${task.status}`}
                      task={task}
                      statuses={props.statuses}
                      onSaveTask={props.onSaveTask}
                      messages={props.messages}
                    />
                  ),
                },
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
                { label: m.startDate, value: date(task.starts_on) },
                {
                  label: m.columnDue,
                  value: <DueDate value={task.due_on} state={props.dueState(task)} locale={props.locale} />,
                },
                { label: m.columnProgress, value: <ProgressBar value={task.progress} width="full" /> },
                { label: m.category, value: task.category_name || "—" },
                { label: m.milestone, value: task.milestone_name || "—" },
                {
                  label: m.parentTask,
                  value: parent ? (
                    <TextButton onClick={() => props.onOpenTask(parent.id)}>{parent.title}</TextButton>
                  ) : (
                    "—"
                  ),
                },
              ]}
            />
          </Panel>
        }
      >
        <Panel icon={<FileText />} title={task.title}>
          <TaskChips task={task} hideAssignee={true} />
          <Text as="p" tone={task.description ? "default" : "muted"} preserveLines={true}>
            {task.description || m.noDescription}
          </Text>
        </Panel>

        {children.length > 0 && (
          <Panel icon={<ListTree />} title={m.subtasks} meta={String(children.length)}>
            <Stack gap="sm">
              {children.map((child) => (
                <TextButton key={child.id} onClick={() => props.onOpenTask(child.id)}>
                  {child.title}
                </TextButton>
              ))}
            </Stack>
          </Panel>
        )}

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
          <Form layout="row" onSubmit={(event) => void props.onCreateComment(event)}>
            <MarkdownEditor
              name="body"
              placeholder={m.writeComment}
              ariaLabel={m.writeComment}
              size="sm"
              onUploadFiles={props.onUploadAttachmentFiles}
            />
            <IconButton type="submit" variant="primary" label={m.sendComment} icon={<Send />} />
          </Form>
        </Panel>

        <Panel icon={<Image />} title={m.attachments}>
          <AttachmentGrid
            attachments={props.attachments}
            emptyLabel={m.emptyMedia}
            insertTarget="body"
            insertLabel={m.insertMedia}
          />
          <Form layout="row" onSubmit={(event) => void props.onUploadAttachment(event)}>
            <Input name="file" type="file" accept="image/*,video/*" aria-label={m.mediaFile} required />
            <Button type="submit" variant="secondary" icon={<Image />}>
              {m.uploadMedia}
            </Button>
          </Form>
        </Panel>
      </SplitLayout>
    </Stack>
  );
}
