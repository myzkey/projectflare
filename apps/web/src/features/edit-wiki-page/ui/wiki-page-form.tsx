import {
  Button,
  Field,
  FieldRow,
  FileButton,
  Form,
  Inline,
  Input,
  insertMarkdownSnippet,
  MarkdownEditor,
  Panel,
} from "@projectflare/ui";
import { FilePlus2, Paperclip, Pencil, Save } from "lucide-react";
import { AttachmentGrid, attachmentNs, useAttachments, useUploadAttachments } from "@/entities/attachment";
import { useSaveWikiPage, wikiNs } from "@/entities/wiki-page";
import type { WikiPage } from "@/shared/api";
import { commonNs, useAppTranslation } from "@/shared/i18n";

const editorName = "body_markdown";

/**
 * Writes a new page (no `page`) or a new revision of one.
 * Files are attached to `page`, or to `attachTo` while the new page does not exist yet.
 */
export function WikiPageForm(props: {
  projectId: string | null;
  page: WikiPage | null;
  attachTo: WikiPage | null;
  onSaved(page: WikiPage): void;
  /** Shows a Cancel button. */
  onCancel?(): void;
}) {
  const { t } = useAppTranslation(wikiNs);
  const { t: attachmentT } = useAppTranslation(attachmentNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const page = props.page;
  const owner = { kind: "wiki", id: (page ?? props.attachTo)?.id ?? null } as const;
  const attachments = useAttachments({ kind: "wiki", id: page?.id ?? null });
  const upload = useUploadAttachments(owner);
  const savePage = useSaveWikiPage(props.projectId);

  return (
    <Panel icon={page ? <Pencil /> : <FilePlus2 />} title={page ? t("editPage") : t("newPage")}>
      <Form
        key={page?.id ?? "new"}
        onSubmit={(event) => {
          event.preventDefault();
          const body = Object.fromEntries(new FormData(event.currentTarget).entries());
          savePage.mutate({ pageId: page?.id ?? null, body }, { onSuccess: props.onSaved });
        }}
      >
        <FieldRow layout="wide-start">
          <Field label={t("pageTitle")}>
            <Input name="title" defaultValue={page?.title ?? ""} required />
          </Field>
          <Field label={t("slug")}>
            <Input name="slug" defaultValue={page?.slug ?? ""} placeholder="getting-started" />
          </Field>
        </FieldRow>
        <MarkdownEditor
          name={editorName}
          placeholder={t("markdownBody")}
          ariaLabel={t("markdownBody")}
          value={page?.body_markdown ?? ""}
          size="lg"
          onUploadFiles={upload}
        />
        <Inline justify="between" gap="sm" wrap={true}>
          <FileButton
            label={attachmentT("mediaFile")}
            icon={<Paperclip />}
            accept="image/*,video/*"
            onFiles={async (files) => {
              for (const snippet of await upload(files)) insertMarkdownSnippet(editorName, snippet);
            }}
          />
          <Inline gap="sm">
            {props.onCancel && (
              <Button variant="secondary" onClick={props.onCancel}>
                {commonT("cancel")}
              </Button>
            )}
            <Button type="submit" icon={<Save />}>
              {t("savePage")}
            </Button>
          </Inline>
        </Inline>
      </Form>
      {page && attachments.length > 0 && (
        <AttachmentGrid attachments={attachments} copyable={true} insertTarget={editorName} />
      )}
    </Panel>
  );
}
