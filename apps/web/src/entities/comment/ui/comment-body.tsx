import { MarkdownView, TextButton } from "@projectflare/ui";
import { useState } from "react";
import { TaskMarkdown } from "@/entities/task/@x/comment";
import { useAppTranslation } from "@/shared/i18n";
import { commentNs } from "../i18n";

const limit = 280;

/**
 * The first `limit` characters, not cutting a word in two (a task reference cut short would name another task):
 * a word that runs past the limit is left out, unless it is the only one.
 */
function shortened(body: string) {
  const cut = body.slice(0, limit);
  const whole = /\s/.test(body[limit] ?? "") ? cut : cut.replace(/\S+$/, "") || cut;
  return `${whole.trimEnd()}...`;
}

/** A comment's Markdown, folded when it is long; with `projectId`, its task references are links (TaskMarkdown). */
export function CommentBody(props: { body: string; projectId?: string | null }) {
  const { t } = useAppTranslation(commentNs);
  const [expanded, setExpanded] = useState(false);
  const shouldTruncate = props.body.length > limit;
  const text = shouldTruncate && !expanded ? shortened(props.body) : props.body;

  return (
    <>
      {props.projectId ? (
        <TaskMarkdown projectId={props.projectId} markdown={text} />
      ) : (
        <MarkdownView markdown={text} />
      )}
      {shouldTruncate && (
        <TextButton onClick={() => setExpanded((current) => !current)}>
          {expanded ? t("collapse") : t("expand")}
        </TextButton>
      )}
    </>
  );
}
