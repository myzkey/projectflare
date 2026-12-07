import type { Attachment, Locale, Messages, Task, TaskComment, TaskStatusDefinition } from "@projectflare/admin";
import {
  Button,
  Form,
  IconButton,
  Inline,
  Input,
  ListItem,
  MarkdownEditor,
  Panel,
  SegmentedControl,
  SegmentedItem,
  SplitLayout,
  Stack,
  Text,
  TextButton,
} from "@projectflare/ui";
import { CheckCircle2, Columns3, Image, MessageSquare, Send, Settings2 } from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
import { AttachmentGrid } from "@/shared/attachments/attachment-grid";
import { formatDate } from "@/shared/format-date";
import { CommentBody } from "./comment-body";
import { StatusSettingsDialog } from "./status-settings-dialog";
import { TaskBoard } from "./task-board";
import { TaskFilterTabs } from "./task-filter-tabs";
import { countTasks, createTaskClassifier, type TaskFilter } from "./task-filters";
import { TaskList } from "./task-list";
import { flattenTasks } from "./task-tree";

export function Overview(props: {
  tasks: Task[];
  statuses: TaskStatusDefinition[];
  selectedTask: Task | null;
  comments: TaskComment[];
  attachments: Attachment[];
  onSelectTask(id: string): void;
  onSaveTask(task: Task, patch: Partial<Task>): Promise<void>;
  onCreateStatus(event: FormEvent<HTMLFormElement>): Promise<void>;
  onSaveStatus(status: TaskStatusDefinition, patch: Partial<TaskStatusDefinition>): Promise<void>;
  onCreateComment(event: FormEvent<HTMLFormElement>): Promise<void>;
  commentLimit: number;
  canLoadMoreComments: boolean;
  onLoadMoreComments(): Promise<void>;
  onUploadAttachment(event: FormEvent<HTMLFormElement>): Promise<void>;
  onUploadAttachmentFiles(files: File[]): Promise<string[]>;
  messages: Messages;
  locale: Locale;
}) {
  const [taskView, setTaskView] = useState<"list" | "board">("list");
  const [filter, setFilter] = useState<TaskFilter>("all");
  const [statusSettingsOpen, setStatusSettingsOpen] = useState(false);
  const classifier = useMemo(() => createTaskClassifier(props.statuses), [props.statuses]);
  const counts = useMemo(() => countTasks(props.tasks, classifier.matches), [props.tasks, classifier]);
  const filteredTasks = useMemo(
    () => props.tasks.filter(classifier.matches[filter]),
    [props.tasks, classifier, filter],
  );
  const visibleTasks = useMemo(() => flattenTasks(filteredTasks), [filteredTasks]);

  return (
    <SplitLayout
      sideBySideFrom="xl"
      stickyAside={true}
      aside={
        <>
          <Panel
            icon={<MessageSquare />}
            title={props.messages.overview.comments}
            meta={
              props.selectedTask
                ? props.messages.overview.latestComments(props.comments.length, props.commentLimit)
                : props.messages.overview.noTask
            }
          >
            <Stack gap="sm">
              {props.comments.length ? (
                props.comments.map((comment) => (
                  <ListItem
                    key={comment.id}
                    title={comment.author_name || props.messages.overview.unknown}
                    meta={formatDate(comment.created_at, props.locale)}
                  >
                    <CommentBody
                      body={comment.body}
                      moreLabel={props.messages.overview.expandComment}
                      lessLabel={props.messages.overview.collapseComment}
                    />
                  </ListItem>
                ))
              ) : (
                <Text as="p" tone="muted">
                  {props.messages.overview.emptyComments}
                </Text>
              )}
              {props.canLoadMoreComments && (
                <TextButton onClick={() => void props.onLoadMoreComments()}>
                  {props.messages.overview.showMoreComments}
                </TextButton>
              )}
            </Stack>
            <Form layout="row" onSubmit={(event) => void props.onCreateComment(event)}>
              <MarkdownEditor
                name="body"
                placeholder={props.messages.overview.writeComment}
                ariaLabel={props.messages.overview.writeComment}
                size="sm"
                onUploadFiles={props.onUploadAttachmentFiles}
              />
              <IconButton type="submit" variant="primary" label={props.messages.overview.sendComment} icon={<Send />} />
            </Form>
          </Panel>

          <Panel
            icon={<Image />}
            title={props.messages.overview.attachments}
            meta={props.selectedTask?.title ?? props.messages.overview.noTask}
          >
            <AttachmentGrid
              attachments={props.attachments}
              emptyLabel={props.messages.overview.emptyMedia}
              insertTarget="body"
              insertLabel={props.messages.overview.insertMedia}
            />
            <Form onSubmit={(event) => void props.onUploadAttachment(event)}>
              <Input
                name="file"
                type="file"
                accept="image/*,video/*"
                aria-label={props.messages.overview.mediaFile}
                required
              />
              <Button type="submit" icon={<Image />} fullWidth={true}>
                {props.messages.overview.uploadMedia}
              </Button>
            </Form>
          </Panel>
        </>
      }
    >
      <Panel
        icon={<CheckCircle2 />}
        title={props.messages.overview.tasks}
        meta={props.messages.overview.taskCount(props.tasks.length)}
        actions={
          <Inline gap="sm">
            <SegmentedControl label={props.messages.overview.taskView}>
              <SegmentedItem icon={<CheckCircle2 />} active={taskView === "list"} onClick={() => setTaskView("list")}>
                {props.messages.overview.listView}
              </SegmentedItem>
              <SegmentedItem icon={<Columns3 />} active={taskView === "board"} onClick={() => setTaskView("board")}>
                {props.messages.overview.boardView}
              </SegmentedItem>
            </SegmentedControl>
            <Button
              variant="secondary"
              size="sm"
              icon={<Settings2 />}
              compactLabel={true}
              onClick={() => setStatusSettingsOpen(true)}
            >
              {props.messages.overview.statuses}
            </Button>
          </Inline>
        }
      >
        <TaskFilterTabs value={filter} counts={counts} onChange={setFilter} messages={props.messages} />
        {taskView === "list" ? (
          <TaskList
            tasks={visibleTasks}
            statuses={props.statuses}
            selectedTask={props.selectedTask}
            dueState={classifier.dueState}
            onSelectTask={props.onSelectTask}
            onSaveTask={props.onSaveTask}
            messages={props.messages}
            locale={props.locale}
          />
        ) : (
          <TaskBoard
            tasks={filteredTasks}
            statuses={props.statuses}
            selectedTask={props.selectedTask}
            dueState={classifier.dueState}
            onSelectTask={props.onSelectTask}
            onSaveTask={props.onSaveTask}
            messages={props.messages}
            locale={props.locale}
          />
        )}
      </Panel>

      <StatusSettingsDialog
        open={statusSettingsOpen}
        onClose={() => setStatusSettingsOpen(false)}
        statuses={props.statuses}
        onCreateStatus={props.onCreateStatus}
        onSaveStatus={props.onSaveStatus}
        messages={props.messages}
      />
    </SplitLayout>
  );
}
