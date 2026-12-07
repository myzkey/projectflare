import type { Attachment, Locale, Messages, WikiPage, WikiRevision } from "@projectflare/admin";
import {
  Button,
  EmptyState,
  Field,
  FieldRow,
  FileButton,
  Form,
  Inline,
  Input,
  insertMarkdownSnippet,
  MarkdownEditor,
  MarkdownView,
  NavLayout,
  NavList,
  NavListItem,
  Panel,
  Stack,
  Text,
} from "@projectflare/ui";
import { BookOpenText, FilePlus2, History, Image, Paperclip, Pencil, Save } from "lucide-react";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { type FormEvent, useState } from "react";
import { AttachmentGrid } from "@/shared/attachments/attachment-grid";
import { formatDate } from "@/shared/format-date";
import { RevisionHistoryDialog } from "./revision-history-dialog";

const modes = ["view", "edit", "new"] as const;

export function Wiki(props: {
  pages: WikiPage[];
  selectedPage: WikiPage | null;
  revisions: WikiRevision[];
  attachments: Attachment[];
  onSelectPage(id: string): void;
  /** Saves the form as a new page (pageId null) or over an existing one; resolves to whether it was saved. */
  onSaveWiki(event: FormEvent<HTMLFormElement>, pageId: string | null): Promise<boolean>;
  onUploadAttachmentFiles(files: File[]): Promise<string[]>;
  messages: Messages;
  locale: Locale;
}) {
  const m = props.messages.wiki;
  // Reading is the default; editing and creating are modes in the URL so they survive a reload.
  const [mode, setMode] = useQueryState("mode", parseAsStringLiteral(modes).withDefault("view"));
  const [historyOpen, setHistoryOpen] = useState(false);
  const page = props.selectedPage;
  const editing = mode === "new" ? null : page;
  const showForm = mode === "new" || (mode === "edit" && page) || !props.pages.length;
  const latest = [...props.revisions].sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;

  return (
    <NavLayout
      nav={
        <Panel density="compact" icon={<BookOpenText />} title={m.pages} meta={m.pageCount(props.pages.length)}>
          <Button
            variant="secondary"
            size="sm"
            icon={<FilePlus2 />}
            fullWidth={true}
            onClick={() => void setMode("new")}
          >
            {m.newPage}
          </Button>
          <NavList label={m.pages}>
            {props.pages.map((item) => (
              <NavListItem
                key={item.id}
                title={item.title}
                description={`/${item.slug}`}
                active={mode !== "new" && item.id === page?.id}
                onClick={() => {
                  props.onSelectPage(item.id);
                  void setMode(null);
                }}
              />
            ))}
          </NavList>
        </Panel>
      }
    >
      {showForm ? (
        <Panel icon={editing ? <Pencil /> : <FilePlus2 />} title={editing ? m.editPage : m.newPage}>
          <Form
            key={editing?.id ?? "new"}
            onSubmit={async (event) => {
              if (await props.onSaveWiki(event, editing?.id ?? null)) void setMode(null);
            }}
          >
            <FieldRow layout="wide-start">
              <Field label={m.pageTitle}>
                <Input name="title" defaultValue={editing?.title ?? ""} required />
              </Field>
              <Field label={m.slug}>
                <Input name="slug" defaultValue={editing?.slug ?? ""} placeholder="getting-started" />
              </Field>
            </FieldRow>
            <MarkdownEditor
              name="body_markdown"
              placeholder={m.markdownBody}
              ariaLabel={m.markdownBody}
              value={editing?.body_markdown ?? ""}
              size="lg"
              onUploadFiles={props.onUploadAttachmentFiles}
            />
            <Inline justify="between" gap="sm" wrap={true}>
              <FileButton
                label={m.mediaFile}
                icon={<Paperclip />}
                accept="image/*,video/*"
                onFiles={async (files) => {
                  for (const snippet of await props.onUploadAttachmentFiles(files)) {
                    insertMarkdownSnippet("body_markdown", snippet);
                  }
                }}
              />
              <Inline gap="sm">
                {props.pages.length > 0 && (
                  <Button variant="secondary" onClick={() => void setMode(null)}>
                    {props.messages.overview.cancel}
                  </Button>
                )}
                <Button type="submit" icon={<Save />}>
                  {m.savePage}
                </Button>
              </Inline>
            </Inline>
          </Form>
          {editing && props.attachments.length > 0 && (
            <AttachmentGrid
              attachments={props.attachments}
              showMarkdown={true}
              copyLabel={m.copyMarkdown}
              emptyLabel={m.emptyMedia}
              insertTarget="body_markdown"
              insertLabel={m.insertMedia}
            />
          )}
        </Panel>
      ) : page ? (
        <Stack gap="md">
          <Panel
            icon={<BookOpenText />}
            title={page.title}
            actions={
              <Inline gap="sm">
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<History />}
                  compactLabel={true}
                  onClick={() => setHistoryOpen(true)}
                >
                  {`${m.history} ${props.revisions.length}`}
                </Button>
                <Button variant="secondary" size="sm" icon={<Pencil />} onClick={() => void setMode("edit")}>
                  {props.messages.overview.edit}
                </Button>
              </Inline>
            }
          >
            <Text size="xs" tone="muted">
              {[
                `/${page.slug}`,
                latest && m.lastEdited(latest.author_name || m.unknown, formatDate(latest.created_at, props.locale)),
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            {page.body_markdown?.trim() ? (
              <MarkdownView markdown={page.body_markdown} size="md" />
            ) : (
              <EmptyState>{m.emptyPage}</EmptyState>
            )}
          </Panel>
          {props.attachments.length > 0 && (
            <Panel icon={<Image />} title={m.attachments} meta={String(props.attachments.length)}>
              <AttachmentGrid
                attachments={props.attachments}
                showMarkdown={true}
                copyLabel={m.copyMarkdown}
                emptyLabel={m.emptyMedia}
              />
            </Panel>
          )}
          <RevisionHistoryDialog
            open={historyOpen}
            onClose={() => setHistoryOpen(false)}
            pageTitle={page.title}
            revisions={props.revisions}
            messages={props.messages}
            locale={props.locale}
          />
        </Stack>
      ) : null}
    </NavLayout>
  );
}
