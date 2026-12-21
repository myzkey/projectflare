import {
  Composer,
  FileButton,
  IconButton,
  InlineInput,
  InlineSelect,
  insertMarkdownSnippet,
  MarkdownEditor,
} from "@projectflare/ui";
import { Paperclip, Send } from "lucide-react";
import { Fragment } from "react";
import { attachmentNs, useUploadAttachments } from "@/entities/attachment";
import { commentNs, useCreateComment } from "@/entities/comment";
import { AssigneeOptions, useAssigneeName } from "@/entities/member";
import { usePermissions } from "@/entities/project";
import { priorities, taskNs, useStatusLabel, useTaskStatuses, useUpdateTask } from "@/entities/task";
import type { Task, TaskPriority, TaskStatus } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";

const editorName = "body";

/** The fields that changed from the task, as a patch for the API (empty when nothing changed). */
export function readTaskChanges(form: HTMLFormElement, task: Task): Partial<Task> {
  const data = new FormData(form);
  const text = (name: string) => String(data.get(name) ?? "").trim();
  const patch: Partial<Task> = {};
  if (text("status") && text("status") !== task.status) patch.status = text("status") as TaskStatus;
  if (text("priority") && text("priority") !== task.priority) patch.priority = text("priority") as TaskPriority;
  if (text("assigneeUserId") !== (task.assignee_user_id ?? "")) patch.assignee_user_id = text("assigneeUserId") || null;
  if ((text("dueOn") || null) !== (task.due_on?.slice(0, 10) ?? null)) patch.due_on = text("dueOn") || null;
  return patch;
}

/**
 * Writes a comment on a task, and like Backlog changes its status, priority, assignee or due date in the same step.
 * Images and videos can be attached, pasted or dropped into the comment.
 */
export function CommentForm({ task }: { task: Task }) {
  const { t } = useAppTranslation(commentNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { t: attachmentT } = useAppTranslation(attachmentNs);
  const statuses = useTaskStatuses(task.project_id);
  const statusLabel = useStatusLabel();
  const updateTask = useUpdateTask(task.project_id);
  const createComment = useCreateComment(task.id, task.project_id);
  const upload = useUploadAttachments({ kind: "task", id: task.id });
  const assigneeName = useAssigneeName(task.project_id);
  // Viewers read comments but don't write them (or change the task).
  if (!usePermissions(task.project_id).canEdit) return null;

  return (
    <Composer
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const body = String(new FormData(form).get(editorName) || "").trim();
        const patch = readTaskChanges(form, task);
        if (Object.keys(patch).length) {
          // Shows the new assignee's name right away; the server goes by the id.
          if ("assignee_user_id" in patch) patch.assignee_name = assigneeName(patch.assignee_user_id ?? null);
          updateTask.mutate({ task, patch });
        }
        if (!body) return;
        // Cleared right away, so a file pasted while the comment is saving is not lost; restored if saving fails.
        form.reset();
        createComment.mutate(body, { onError: () => insertMarkdownSnippet(editorName, body) });
      }}
      // Remounted when the task changes, so the fields show its current values again; and when the statuses
      // arrive: a select drawn before its options exist would show (and send) the first status instead.
      fields={
        <Fragment
          key={`${task.id}-${task.status}-${task.priority}-${task.assignee_user_id}-${task.due_on}-${statuses.length}`}
        >
          <InlineSelect label={taskT("field.status")} name="status" defaultValue={task.status}>
            {statuses.map((status) => (
              <option key={status.id} value={status.id}>
                {statusLabel(status)}
              </option>
            ))}
          </InlineSelect>
          <InlineSelect label={taskT("field.priority")} name="priority" defaultValue={task.priority}>
            {priorities.map((value) => (
              <option key={value} value={value}>
                {taskT(`priority.${value}`)}
              </option>
            ))}
          </InlineSelect>
          <InlineSelect
            label={taskT("field.assignee")}
            name="assigneeUserId"
            defaultValue={task.assignee_user_id ?? ""}
          >
            <AssigneeOptions
              projectId={task.project_id}
              current={{ id: task.assignee_user_id, name: task.assignee_name }}
            />
          </InlineSelect>
          <InlineInput
            label={taskT("field.due")}
            name="dueOn"
            type="date"
            defaultValue={task.due_on?.slice(0, 10) ?? ""}
          />
        </Fragment>
      }
      start={
        <FileButton
          label={attachmentT("attach")}
          icon={<Paperclip />}
          accept="image/*,video/*"
          onFiles={async (files) => {
            for (const snippet of await upload(files)) insertMarkdownSnippet(editorName, snippet);
          }}
        />
      }
      end={<IconButton type="submit" variant="primary" label={t("send")} icon={<Send />} />}
    >
      <MarkdownEditor
        name={editorName}
        placeholder={t("write")}
        ariaLabel={t("write")}
        size="sm"
        onUploadFiles={upload}
      />
    </Composer>
  );
}
