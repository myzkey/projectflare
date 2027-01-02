import {
  ActivityChangeLine,
  ActivityChangeRow,
  ActivityComment,
  ActivityTimeline,
  EmptyState,
  IconButton,
  TextButton,
} from "@projectflare/ui";
import { CalendarDays, CircleDot, FilePlus2, Pencil, SignalHigh, UserRound } from "lucide-react";
import { useState } from "react";
import { CommentBody, commentNs } from "@/entities/comment";
import { useAssigneeName } from "@/entities/member";
import { usePermissions, useSession } from "@/entities/project";
import { describeTaskEvent, taskNs, useStatusLabel, useTaskStatuses } from "@/entities/task";
import { EditCommentForm } from "@/features/edit-comment";
import { CommentReactions } from "@/features/react-to-comment";
import type { Task, TaskEvent, TaskTimelineItem } from "@/shared/api";
import { commonNs, useAppTranslation } from "@/shared/i18n";
import { formatDate, formatShortDate, serverTime } from "@/shared/lib";
import { taskDetailNs } from "../i18n";
import { useTaskFamily } from "../model/use-task-family";
import { useTaskTimeline } from "../model/use-task-timeline";

type Entry =
  | { kind: "comment"; item: Extract<TaskTimelineItem, { kind: "comment" }> }
  | { kind: "change"; events: TaskEvent[]; operations: number };

/** How long after one change the same person's next still counts as the same run (ten minutes). */
const runGap = 10 * 60 * 1000;

/**
 * What made a change that no person made: an automation rule, or the channel of a change with no user behind it
 * (`actor_type: "system"`: a webhook's delivery, a recurrence). Null for a person's change.
 */
export function channelActor(event: TaskEvent): Exclude<TaskEvent["source"], "ui"> | null {
  if (event.actor_type === "automation") return "automation";
  return event.actor_type === "system" && event.source !== "ui" ? event.source : null;
}

// A person's changes go together; so do one channel's (a webhook's are not a recurrence's).
const actorKey = (event: TaskEvent) => `${event.actor_type}:${event.actor_user_id ?? channelActor(event) ?? ""}`;

/**
 * Oldest first, so the newest sits by the comment box. Comments stay as they are. Changes one person made in a run
 * (each within ten minutes of the one before, no comment between) make one entry; a task's creation stays apart.
 */
export function entriesOf(newestFirst: TaskTimelineItem[]): Entry[] {
  const entries: Entry[] = [];
  for (const item of [...newestFirst].reverse()) {
    if (item.kind === "comment") {
      entries.push({ kind: "comment", item });
      continue;
    }
    const event = item.event;
    const last = entries.at(-1);
    const previous = last?.kind === "change" ? last.events.at(-1) : undefined;
    const sameRun =
      last?.kind === "change" &&
      previous !== undefined &&
      previous.field !== "created" &&
      event.field !== "created" &&
      actorKey(previous) === actorKey(event) &&
      Date.parse(event.occurred_at) - Date.parse(previous.occurred_at) <= runGap;
    if (sameRun && last?.kind === "change") {
      if (previous.operation_id !== event.operation_id) last.operations += 1;
      last.events.push(event);
    } else entries.push({ kind: "change", events: [event], operations: 1 });
  }
  return entries;
}

/** A run's changes by field: each field's value before the first change and after the last, in first-seen order. */
export function netChanges(events: TaskEvent[]): TaskEvent[] {
  const byField = new Map<string, TaskEvent>();
  for (const event of events) {
    const seen = byField.get(event.field);
    byField.set(event.field, seen ? { ...seen, new_value: event.new_value } : event);
  }
  return [...byField.values()];
}

const fieldIcon: Record<string, typeof Pencil> = {
  created: FilePlus2,
  status: CircleDot,
  assignee_user_id: UserRound,
  due_on: CalendarDays,
  starts_on: CalendarDays,
  priority: SignalHigh,
};

/**
 * A task's comments and changes in one timeline, so a comment written about a change (why it was moved to done,
 * why the date slipped) stands next to it.
 */
export function TaskTimeline({ task, hideChanges = false }: { task: Task; hideChanges?: boolean }) {
  const { t, locale } = useAppTranslation(taskDetailNs);
  const { t: taskT } = useAppTranslation(taskNs);
  const { t: commonT } = useAppTranslation(commonNs);
  const { t: commentT } = useAppTranslation(commentNs);
  const { me } = useSession();
  const { canEdit } = usePermissions(task.project_id);
  // The comment being edited, in place of its text.
  const [editing, setEditing] = useState<string | null>(null);
  const { items, hasMore, loadMore, isPending } = useTaskTimeline(task.project_id, task.id);
  const statuses = useTaskStatuses(task.project_id);
  const statusLabel = useStatusLabel();
  const userName = useAssigneeName(task.project_id);
  const family = useTaskFamily(task);
  const labels = {
    status: (id: string) => {
      const status = statuses.find((candidate) => candidate.id === id);
      return status ? statusLabel(status) : id;
    },
    priority: (value: string) => taskT(`priority.${value as Task["priority"]}`),
    user: userName,
    task: family.titleOf,
    date: (value: string) => formatShortDate(value, locale),
  };
  const actor = (event: TaskEvent) => {
    const channel = channelActor(event);
    if (channel) return channel === "automation" ? t("automation") : t(`source.${channel}`);
    return event.actor_name || userName(event.actor_user_id) || t("someone");
  };
  const exact = (at: string) => serverTime(at).toLocaleString(locale);
  // Created: the brand colour; done: green; another status: blue; anything else stays grey.
  const toneOf = (event: TaskEvent) => {
    if (event.field === "created") return "brand" as const;
    if (event.field !== "status") return "neutral" as const;
    return statuses.find((status) => status.id === event.new_value)?.is_done ? ("success" as const) : ("info" as const);
  };

  return (
    <ActivityTimeline
      label={t("activity")}
      before={hasMore && <TextButton onClick={loadMore}>{t("showOlder")}</TextButton>}
      empty={!items.length ? isPending ? <span /> : <EmptyState>{t("activityEmpty")}</EmptyState> : undefined}
    >
      {entriesOf(items)
        .filter((entry) => !hideChanges || entry.kind === "comment")
        .map((entry) => {
          if (entry.kind === "comment") {
            const { comment, at } = entry.item;
            // Its author may change it (while they may still write on the task).
            const mine = canEdit && Boolean(me?.id) && comment.author_user_id === me?.id;
            return (
              <ActivityComment
                key={comment.id}
                author={comment.author_name || commonT("unknown")}
                time={formatDate(at, locale)}
                timeTitle={exact(at)}
                meta={comment.updated_at && comment.updated_at !== comment.created_at ? commentT("edited") : undefined}
                actions={
                  mine &&
                  editing !== comment.id && (
                    <IconButton
                      label={commentT("editComment")}
                      icon={<Pencil />}
                      variant="ghost"
                      size="sm"
                      onClick={() => setEditing(comment.id)}
                    />
                  )
                }
                footer={
                  editing !== comment.id &&
                  (canEdit || Boolean(comment.reactions?.length)) && (
                    <CommentReactions task={task} comment={comment} meId={me?.id ?? null} canReact={canEdit} />
                  )
                }
              >
                {editing === comment.id ? (
                  <EditCommentForm task={task} comment={comment} onDone={() => setEditing(null)} />
                ) : (
                  <CommentBody body={comment.body} projectId={task.project_id} />
                )}
              </ActivityComment>
            );
          }
          const first = entry.events[0] as TaskEvent;
          const Icon = fieldIcon[first.field] ?? Pencil;
          // A change no person made (an automation's, a webhook's) is said apart: in some languages a person's phrase
          // is not one (Korean's 님이).
          const byAutomation = channelActor(first) !== null;
          const changedSummary = (fields: string) =>
            t(byAutomation ? "changedByAutomation" : "changedSummary", { fields });
          const common = {
            icon: <Icon />,
            tone: toneOf(entry.events.at(-1) ?? first),
            actor: actor(first),
            time: formatDate((entry.events.at(-1) ?? first).occurred_at, locale),
            timeTitle: exact((entry.events.at(-1) ?? first).occurred_at),
            // The channel, unless it is already named as the actor (a webhook's or a recurrence's change).
            meta: first.source === "ui" || first.actor_type === "system" ? undefined : t(`source.${first.source}`),
          };
          if (first.field === "created")
            return (
              <ActivityChangeRow
                key={first.id}
                {...common}
                summary={t(byAutomation ? "createdByAutomation" : "createdSummary")}
              />
            );
          const changes = netChanges(entry.events).map((event) => ({
            event,
            change: describeTaskEvent(event, labels),
          }));
          const line = ({ event, change }: (typeof changes)[number]) => {
            if (change.kind === "created") return null;
            const field = taskT(`field.${change.field}`);
            return change.kind === "edited" ? (
              <ActivityChangeLine key={event.id} field={field} note={t("edited")} />
            ) : (
              <ActivityChangeLine key={event.id} field={field} from={change.from} to={change.to ?? t("none")} />
            );
          };
          const names = changes.flatMap(({ change }) =>
            change.kind === "created" ? [] : [taskT(`field.${change.field}`)],
          );
          const only = changes.length === 1 ? changes[0] : undefined;
          const times = entry.operations > 1 ? t("times", { count: entry.operations }) : "";
          // One field changed once: what it went from and to, in the line itself.
          if (only && entry.operations === 1 && only.change.kind === "changed") {
            return (
              <ActivityChangeRow
                key={first.id}
                {...common}
                summary={`${changedSummary(names[0] ?? "")} · ${only.change.from ? `${only.change.from} → ` : ""}${only.change.to ?? t("none")}`}
              />
            );
          }
          return (
            <ActivityChangeRow
              key={first.id}
              {...common}
              summary={`${changedSummary(names.join(t("listSeparator")))}${times}`}
              details={changes.map(line)}
              detailsLabel={t("showChanges")}
            />
          );
        })}
    </ActivityTimeline>
  );
}
