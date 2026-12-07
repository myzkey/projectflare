import { FileButton, Form, IconButton, insertMarkdownSnippet, MarkdownEditor } from "@projectflare/ui";
import { Paperclip, Send } from "lucide-react";
import { attachmentNs, useUploadAttachments } from "@/entities/attachment";
import { commentNs, useCreateComment } from "@/entities/comment";
import { useAppTranslation } from "@/shared/i18n";

const editorName = "body";

/** Writes a comment on a task; images and videos can be attached, pasted or dropped into it. */
export function CommentForm(props: { taskId: string; projectId: string | null }) {
  const { t } = useAppTranslation(commentNs);
  const { t: attachmentT } = useAppTranslation(attachmentNs);
  const createComment = useCreateComment(props.taskId, props.projectId);
  const upload = useUploadAttachments({ kind: "task", id: props.taskId });

  return (
    <Form
      layout="row"
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const body = String(new FormData(form).get(editorName) || "");
        createComment.mutate(body, { onSuccess: () => form.reset() });
      }}
    >
      <FileButton
        label={attachmentT("attach")}
        icon={<Paperclip />}
        accept="image/*,video/*"
        onFiles={async (files) => {
          for (const snippet of await upload(files)) insertMarkdownSnippet(editorName, snippet);
        }}
      />
      <MarkdownEditor
        name={editorName}
        placeholder={t("write")}
        ariaLabel={t("write")}
        size="sm"
        onUploadFiles={upload}
      />
      <IconButton type="submit" variant="primary" label={t("send")} icon={<Send />} />
    </Form>
  );
}
