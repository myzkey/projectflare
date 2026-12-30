import {
  Button,
  CardGrid,
  EmptyState,
  Field,
  IconButton,
  Inline,
  Input,
  ItemList,
  ItemRow,
  MetricTile,
  PageColumn,
  Panel,
  SegmentedControl,
  SegmentedItem,
  SkeletonGrid,
  Stack,
  Text,
} from "@projectflare/ui";
import {
  AlarmClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Hourglass,
  Plus,
  RotateCcw,
  Timer,
} from "lucide-react";
import { parseAsString, parseAsStringLiteral, useQueryState } from "nuqs";
import { useState } from "react";
import { useCurrentProject } from "@/entities/project";
import { useStatusLabel, useTaskStatuses } from "@/entities/task";
import {
  dayKey,
  lastDay,
  nextPeriod,
  projectReportNs,
  type ReportMarkdownText,
  reportKinds,
  reportMarkdown,
  reportPeriod,
  shiftedQuery,
  splitByDue,
  useProjectReport,
} from "@/features/project-report";
import type { ReportTask } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { formatLongDate, notify, serverTime } from "@/shared/lib";
import { flowMetricsNs, formatDuration } from "@/widgets/flow-metrics";

/**
 * A project's progress in a day, a week from Monday, a month or chosen days (?period=, ?date=, ?from=, ?to=),
 * in the person's own time zone: new and completed tasks, what was overdue at the end, what is due next, status
 * changes and the flow metrics. Copied or downloaded as Markdown with the same numbers.
 */
export function ReportPage({ projectId }: { projectId: string | null }) {
  const { t, locale } = useAppTranslation(projectReportNs);
  const { t: flowT } = useAppTranslation(flowMetricsNs);
  const project = useCurrentProject();
  const statuses = useTaskStatuses(projectId);
  const statusLabel = useStatusLabel();
  const [kind, setKind] = useQueryState("period", parseAsStringLiteral(reportKinds).withDefault("week"));
  const [date, setDate] = useQueryState("date", parseAsString);
  const [from, setFrom] = useQueryState("from", parseAsString);
  const [to, setTo] = useQueryState("to", parseAsString);
  const [today] = useState(() => new Date());
  const period = reportPeriod({ kind, date, from, to }, today);
  const { report, isPending, isError } = useProjectReport(
    projectId,
    period.start.toISOString(),
    period.end.toISOString(),
    // What splitByDue keeps: due before the end of the next period.
    dayKey(nextPeriod(period).end),
  );
  const split = report ? splitByDue(report.open_with_due_date, period) : { overdue: [], upcoming: [] };
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const day = (value: string) => formatLongDate(value, locale, today);
  const range = (start: Date, end: Date) =>
    dayKey(start) === dayKey(end)
      ? day(dayKey(start))
      : t("periodRange", { from: day(dayKey(start)), to: day(dayKey(end)) });
  const periodText = range(period.start, lastDay(period));
  const next = nextPeriod(period);
  const status = (id: string) => {
    const found = statuses.find((item) => item.id === id);
    return found ? statusLabel(found) : id;
  };
  const duration = (hours: number | null) => {
    if (hours === null) return flowT("noValue");
    // As the metrics card writes it, in the reader's units and their singular (1 day).
    return formatDuration(hours, locale);
  };
  const go = (query: { date: string | null; from: string | null; to: string | null }) => {
    void setDate(query.date);
    void setFrom(query.from);
    void setTo(query.to);
  };
  const isCurrent = today >= period.start && today < period.end;

  const text: ReportMarkdownText = {
    heading: t("heading", { project: project?.name ?? "" }),
    period: periodText,
    summary: t("summary"),
    created: t("created"),
    completed: t("completed"),
    overdue: t("overdue"),
    rework: t("rework"),
    leadTime: t("leadTime"),
    cycleTime: t("cycleTime"),
    completedTasks: t("completedTasks"),
    overdueTasks: t("overdueTasks"),
    upcomingTasks: `${t("upcomingTasks")} (${range(next.start, lastDay(next))})`,
    transitions: t("transitions"),
    none: t("none"),
    status,
    duration,
    day,
    due: (value) => t("due", { date: value }),
  };
  const markdown = report ? reportMarkdown(report, split, text) : "";
  const fileName = `${project?.slug ?? "project"}-report-${dayKey(period.start)}_${dayKey(lastDay(period))}.md`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      notify.success(t("copied"));
    } catch {
      notify.error(t("copyFailed"));
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const taskList = (label: string, tasks: Array<ReportTask & { completed_at?: string }>) =>
    tasks.length ? (
      <ItemList label={label}>
        {tasks.map((task) => (
          <ItemRow
            key={task.id}
            title={`${task.task_key ? `${task.task_key} ` : ""}${task.title}`}
            description={[
              task.assignee_name,
              task.completed_at
                ? t("completedOn", { date: day(dayKey(serverTime(task.completed_at))) })
                : task.due_on
                  ? t("due", { date: day(task.due_on) })
                  : null,
              task.completed_at ? null : status(task.status),
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        ))}
      </ItemList>
    ) : (
      <Text tone="muted">{t("none")}</Text>
    );

  return (
    <PageColumn width="wide">
      <Stack gap="xs">
        <Text tone="muted">{t("description")}</Text>
      </Stack>
      <Inline gap="sm" justify="between" wrap={true}>
        <Inline gap="sm" wrap={true}>
          <SegmentedControl label={t("kind")}>
            {reportKinds.map((value) => (
              <SegmentedItem
                key={value}
                active={period.kind === value}
                onClick={() => {
                  void setKind(value === "week" ? null : value);
                  // A custom period starts as the one shown; the others keep its first day.
                  go(
                    value === "custom"
                      ? { date: null, from: dayKey(period.start), to: dayKey(lastDay(period)) }
                      : { date: dayKey(period.start), from: null, to: null },
                  );
                }}
              >
                {t(`kinds.${value}`)}
              </SegmentedItem>
            ))}
          </SegmentedControl>
          <IconButton
            variant="ghost"
            label={t("previous")}
            icon={<ChevronLeft />}
            onClick={() => go(shiftedQuery(period, -1))}
          />
          <IconButton
            variant="ghost"
            label={t("next")}
            icon={<ChevronRight />}
            onClick={() => go(shiftedQuery(period, 1))}
          />
          {period.kind !== "custom" && (
            <Button
              variant="secondary"
              size="sm"
              disabled={isCurrent}
              onClick={() => go({ date: null, from: null, to: null })}
            >
              {t("current")}
            </Button>
          )}
          <Text weight="semibold" aria-live="polite">
            {periodText}
          </Text>
        </Inline>
        <Inline gap="sm">
          <Button variant="secondary" size="sm" icon={<Copy />} disabled={!report} onClick={() => void copy()}>
            {t("copy")}
          </Button>
          <Button variant="secondary" size="sm" icon={<Download />} disabled={!report} onClick={download}>
            {t("download")}
          </Button>
        </Inline>
      </Inline>
      {period.kind === "custom" && (
        <Inline gap="sm" wrap={true}>
          <Field label={t("from")}>
            <Input
              type="date"
              value={dayKey(period.start)}
              onChange={(event) =>
                event.currentTarget.value &&
                go({ date: null, from: event.currentTarget.value, to: dayKey(lastDay(period)) })
              }
            />
          </Field>
          <Field label={t("to")}>
            <Input
              type="date"
              value={dayKey(lastDay(period))}
              onChange={(event) =>
                event.currentTarget.value &&
                go({ date: null, from: dayKey(period.start), to: event.currentTarget.value })
              }
            />
          </Field>
          <Text size="sm" tone="muted">
            {t("customLimit")}
          </Text>
        </Inline>
      )}

      {!report ? (
        isError ? (
          <EmptyState>{t("failed")}</EmptyState>
        ) : (
          isPending && <SkeletonGrid label={t("loading")} count={6} shape="tile" />
        )
      ) : (
        <>
          <CardGrid size="sm">
            <MetricTile icon={<Plus />} label={t("created")} value={number.format(report.created.length)} />
            <MetricTile icon={<CheckCircle2 />} label={t("completed")} value={number.format(report.completed.length)} />
            <MetricTile
              icon={<AlarmClock />}
              label={t("overdue")}
              value={number.format(split.overdue.length)}
              hint={t("overdueHint")}
            />
            <MetricTile icon={<RotateCcw />} label={t("rework")} value={number.format(report.flow.rework_count)} />
            <MetricTile
              icon={<Hourglass />}
              label={t("leadTime")}
              value={duration(report.flow.median_lead_time_hours)}
            />
            <MetricTile icon={<Timer />} label={t("cycleTime")} value={duration(report.flow.median_cycle_time_hours)} />
          </CardGrid>
          <Panel title={t("completedTasks")}>{taskList(t("completedTasks"), report.completed)}</Panel>
          <Panel title={t("overdueTasks")}>{taskList(t("overdueTasks"), split.overdue)}</Panel>
          <Panel title={text.upcomingTasks}>{taskList(t("upcomingTasks"), split.upcoming)}</Panel>
          <Panel title={t("transitions")}>
            {report.transitions.length ? (
              <ItemList label={t("transitions")}>
                {report.transitions.map((item) => (
                  <ItemRow
                    key={item.status}
                    title={status(item.status)}
                    badges={<Text tone="muted">{number.format(item.count)}</Text>}
                  />
                ))}
              </ItemList>
            ) : (
              <Text tone="muted">{t("none")}</Text>
            )}
          </Panel>
          <Text size="sm" tone="muted">
            {t("historyNote")}
          </Text>
        </>
      )}
    </PageColumn>
  );
}
