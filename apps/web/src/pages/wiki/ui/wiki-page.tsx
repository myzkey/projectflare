import {
  Button,
  DocumentPanel,
  EmptyState,
  Inline,
  MarkdownView,
  NavLayout,
  NavList,
  NavListItem,
  Panel,
  Stack,
} from "@projectflare/ui";
import { BookOpenText, FilePlus2, History, Image, Pencil } from "lucide-react";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { useState } from "react";
import { AttachmentGrid, attachmentNs, useAttachments } from "@/entities/attachment";
import { usePermissions } from "@/entities/project";
import { stripLeadingTitle, useWikiPages, useWikiRevisions, wikiNs } from "@/entities/wiki-page";
import { WikiPageForm } from "@/features/edit-wiki-page";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { formatDate } from "@/shared/lib";
import { RevisionHistoryDialog } from "./revision-history-dialog";

const modes = ["view", "edit", "new"] as const;

/** The project's wiki: a list of pages, the open page (?wiki=) to read, and forms to write. */
export function WikiPage({ projectId }: { projectId: string | null }) {
  const { t, locale } = useAppTranslation(wikiNs);
  const { t: attachmentT } = useAppTranslation(attachmentNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const pages = useWikiPages(projectId);
  const [selectedId, setSelectedId] = useQueryState("wiki");
  // Reading is the default; editing and creating are modes in the URL so they survive a reload.
  const [mode, setMode] = useQueryState("mode", parseAsStringLiteral(modes).withDefault("view"));
  const { canEdit } = usePermissions(projectId);
  const [historyOpen, setHistoryOpen] = useState(false);
  const page = pages.find((item) => item.id === selectedId) ?? pages[0] ?? null;
  const revisions = useWikiRevisions(page?.id ?? null);
  const attachments = useAttachments({ kind: "wiki", id: page?.id ?? null });
  const showForm = mode === "new" || (mode === "edit" && page) || !pages.length;
  const latest = [...revisions].sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
  // The title is shown once, as the page's heading; a body that opens with the same H1 does not repeat it.
  const body = page ? stripLeadingTitle(page.body_markdown ?? "", page.title) : "";

  return (
    <NavLayout
      nav={
        <Panel
          density="compact"
          icon={<BookOpenText />}
          title={t("pages")}
          meta={t("pageCount", { count: pages.length })}
        >
          {canEdit && (
            <Button
              variant="secondary"
              size="sm"
              icon={<FilePlus2 />}
              fullWidth={true}
              onClick={() => void setMode("new")}
            >
              {t("newPage")}
            </Button>
          )}
          <NavList label={t("pages")}>
            {pages.map((item) => (
              <NavListItem
                key={item.id}
                title={item.title}
                description={`/${item.slug}`}
                active={mode !== "new" && item.id === page?.id}
                onClick={() => {
                  void setSelectedId(item.id);
                  void setMode(null);
                }}
              />
            ))}
          </NavList>
        </Panel>
      }
    >
      {showForm ? (
        <WikiPageForm
          projectId={projectId}
          page={mode === "new" ? null : page}
          attachTo={page}
          onSaved={(saved) => {
            void setSelectedId(saved.id);
            void setMode(null);
          }}
          onCancel={pages.length > 0 ? () => void setMode(null) : undefined}
        />
      ) : page ? (
        <Stack gap="md">
          <DocumentPanel
            title={page.title}
            meta={[
              `/${page.slug}`,
              latest &&
                t("lastEdited", {
                  author: latest.author_name || commonT("unknown"),
                  date: formatDate(latest.created_at, locale),
                }),
            ]
              .filter(Boolean)
              .join(" · ")}
            actions={
              <Inline gap="sm">
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<History />}
                  compactLabel={true}
                  onClick={() => setHistoryOpen(true)}
                >
                  {`${t("history")} ${revisions.length}`}
                </Button>
                {canEdit && (
                  <Button variant="secondary" size="sm" icon={<Pencil />} onClick={() => void setMode("edit")}>
                    {commonT("edit")}
                  </Button>
                )}
              </Inline>
            }
          >
            {body.trim() ? <MarkdownView markdown={body} size="md" /> : <EmptyState>{t("emptyPage")}</EmptyState>}
          </DocumentPanel>
          {attachments.length > 0 && (
            <Panel icon={<Image />} title={attachmentT("title")} meta={String(attachments.length)}>
              <AttachmentGrid attachments={attachments} copyable={true} />
            </Panel>
          )}
          <RevisionHistoryDialog
            open={historyOpen}
            onClose={() => setHistoryOpen(false)}
            page={page}
            projectId={projectId}
            canRestore={canEdit}
            revisions={revisions}
          />
        </Stack>
      ) : null}
    </NavLayout>
  );
}
