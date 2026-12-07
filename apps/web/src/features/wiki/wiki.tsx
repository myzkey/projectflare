import type { Attachment, Locale, Messages, WikiPage, WikiRevision } from "@projectflare/admin";
import {
  Button,
  FieldRow,
  Form,
  Inline,
  Input,
  ListItem,
  MarkdownEditor,
  NavLayout,
  NavList,
  NavListItem,
  Panel,
  SplitLayout,
  Stack,
} from "@projectflare/ui";
import { BookOpenText, History, Image, Save } from "lucide-react";
import type { FormEvent } from "react";
import { AttachmentGrid } from "@/shared/attachments/attachment-grid";
import { formatDate } from "@/shared/format-date";

export function Wiki(props: {
  pages: WikiPage[];
  selectedPage: WikiPage | null;
  revisions: WikiRevision[];
  attachments: Attachment[];
  onSelectPage(id: string): void;
  onSaveWiki(event: FormEvent<HTMLFormElement>): Promise<void>;
  onUploadAttachment(event: FormEvent<HTMLFormElement>): Promise<void>;
  onUploadAttachmentFiles(files: File[]): Promise<string[]>;
  messages: Messages;
  locale: Locale;
}) {
  return (
    <NavLayout
      nav={
        <Panel
          density="compact"
          icon={<BookOpenText />}
          title={props.messages.wiki.pages}
          meta={props.messages.wiki.pageCount(props.pages.length)}
        >
          <NavList label={props.messages.wiki.pages}>
            {props.pages.map((page) => (
              <NavListItem
                key={page.id}
                title={page.title}
                description={`/${page.slug}`}
                active={page.id === props.selectedPage?.id}
                onClick={() => props.onSelectPage(page.id)}
              />
            ))}
          </NavList>
        </Panel>
      }
    >
      <SplitLayout
        sideBySideFrom="2xl"
        aside={
          <>
            <Panel icon={<History />} title={props.messages.wiki.revisions} meta={props.messages.wiki.history}>
              <Stack gap="sm">
                {props.revisions.map((revision) => (
                  <ListItem
                    key={revision.id}
                    title={revision.author_name || props.messages.wiki.unknown}
                    meta={formatDate(revision.created_at, props.locale)}
                  />
                ))}
              </Stack>
            </Panel>

            <Panel
              icon={<Image />}
              title={props.messages.wiki.attachments}
              meta={props.selectedPage?.title ?? props.messages.overview.noTask}
            >
              <AttachmentGrid
                attachments={props.attachments}
                showMarkdown={true}
                copyLabel={props.messages.wiki.copyMarkdown}
                emptyLabel={props.messages.wiki.emptyMedia}
                insertTarget="body_markdown"
                insertLabel={props.messages.wiki.insertMedia}
              />
              <Form onSubmit={(event) => void props.onUploadAttachment(event)}>
                <Input
                  name="file"
                  type="file"
                  accept="image/*,video/*"
                  aria-label={props.messages.wiki.mediaFile}
                  required
                />
                <Button type="submit" variant="secondary" icon={<Image />}>
                  {props.messages.wiki.uploadMedia}
                </Button>
              </Form>
            </Panel>
          </>
        }
      >
        <Panel
          icon={<Save />}
          title={props.messages.wiki.editor}
          meta={props.messages.wiki.revisionCount(props.revisions.length)}
        >
          <Form onSubmit={(event) => void props.onSaveWiki(event)}>
            <FieldRow layout="wide-start">
              <Input
                name="title"
                placeholder={props.messages.wiki.pageTitle}
                defaultValue={props.selectedPage?.title ?? ""}
                required
              />
              <Input name="slug" placeholder={props.messages.wiki.slug} defaultValue={props.selectedPage?.slug ?? ""} />
            </FieldRow>
            <MarkdownEditor
              key={props.selectedPage?.id ?? "new-wiki-page"}
              name="body_markdown"
              placeholder={props.messages.wiki.markdownBody}
              ariaLabel={props.messages.wiki.markdownBody}
              value={props.selectedPage?.body_markdown ?? ""}
              onUploadFiles={props.onUploadAttachmentFiles}
            />
            <Inline justify="end">
              <Button type="submit" icon={<Save />}>
                {props.messages.wiki.savePage}
              </Button>
            </Inline>
          </Form>
        </Panel>
      </SplitLayout>
    </NavLayout>
  );
}
