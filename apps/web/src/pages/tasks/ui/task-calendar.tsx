import {
  Button,
  CalendarGrid,
  type CalendarItem,
  calendarMonthDays,
  EmptyState,
  GroupSection,
  IconButton,
  Inline,
  SegmentedControl,
  SegmentedItem,
  ShowOn,
  Stack,
  Swatch,
  Text,
} from "@projectflare/ui";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { parseAsString, useQueryState } from "nuqs";
import { type ReactNode, useState } from "react";
import type { DueState, TaskRow } from "@/entities/task";
import type { Task } from "@/shared/api";
import { useAppTranslation } from "@/shared/i18n";
import { formatLongDate } from "@/shared/lib";
import { taskListNs } from "../i18n";
import {
  dayKey,
  monthKey,
  parseMonth,
  parseWeek,
  shiftMonth,
  shiftWeek,
  tasksByDay,
  weekDays,
  weekStart,
} from "../model/calendar-dates";

/** How many tasks a day of the month shows before "N more". */
const perDay = 3;

/**
 * The tasks on the days they are due (or start, when they have no due date), in a month (?month=2026-12) or a week
 * (?week=2026-12-20), with back, forward and today. A day's number, or its "N more", lists the day below
 * (?day=). Phones list the days that have tasks instead of the grid.
 */
export function TaskCalendar(props: {
  tasks: Task[];
  dueState(task: Task): DueState;
  isDone(task: Task): boolean;
  selectedTaskId: string | null;
  onOpenTask(id: string): void;
  /** The task list for a day's tasks. */
  list(rows: TaskRow[]): ReactNode;
}) {
  const { t, locale } = useAppTranslation(taskListNs);
  const [monthParam, setMonth] = useQueryState("month", parseAsString);
  const [weekParam, setWeek] = useQueryState("week", parseAsString);
  const [day, setDay] = useQueryState("day", parseAsString);
  // Today as the page opened (a calendar left open past midnight moves on when it is opened again).
  const [today] = useState(() => new Date());
  const week = parseWeek(weekParam);
  const month = parseMonth(monthParam) ?? new Date(today.getFullYear(), today.getMonth(), 1);
  const days = week ? weekDays(week) : calendarMonthDays(month.getFullYear(), month.getMonth());
  const byDay = tasksByDay(props.tasks);
  const undated = props.tasks.length - [...byDay.values()].reduce((sum, tasks) => sum + tasks.length, 0);
  const shownKeys = new Set(days.map(dayKey));
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale === "pseudo" ? "en" : locale, { ...options, calendar: "gregory" });
  const title = week
    ? format({ year: "numeric", month: "short", day: "numeric" }).formatRange(week, days[6] as Date)
    : format({ year: "numeric", month: "long" }).format(month);
  const toneOf = (task: Task): CalendarItem["tone"] => {
    if (props.isDone(task)) return "muted";
    const state = props.dueState(task);
    return state === "overdue" ? "danger" : state === "soon" ? "warning" : "default";
  };
  const items = new Map(
    [...byDay].map(([key, tasks]) => [
      key,
      tasks.map((task) => ({
        id: task.id,
        label: task.title,
        tone: toneOf(task),
        leading: task.category_color ? <Swatch color={task.category_color} size="sm" /> : undefined,
      })),
    ]),
  );
  // Moving on keeps the kind (month or week) and closes the day's list.
  const go = (next: { month?: Date; week?: Date }) => {
    void setDay(null);
    void setMonth(next.month ? monthKey(next.month) : null);
    void setWeek(next.week ? dayKey(next.week) : null);
  };
  const isThisPeriod = week ? dayKey(week) === dayKey(weekStart(today)) : monthKey(month) === monthKey(today);
  const dayRows = (key: string) => (byDay.get(key) ?? []).map((task) => ({ task, depth: 0 }));
  const agendaDays = [...byDay.keys()].filter((key) => shownKeys.has(key)).sort();

  return (
    <Stack gap="md">
      <Inline gap="sm" justify="between" wrap={true}>
        <Inline gap="sm">
          <IconButton
            variant="ghost"
            label={week ? t("previousWeek") : t("previousMonth")}
            icon={<ChevronLeft />}
            onClick={() => go(week ? { week: shiftWeek(week, -1) } : { month: shiftMonth(month, -1) })}
          />
          <IconButton
            variant="ghost"
            label={week ? t("nextWeek") : t("nextMonth")}
            icon={<ChevronRight />}
            onClick={() => go(week ? { week: shiftWeek(week, 1) } : { month: shiftMonth(month, 1) })}
          />
          <Button
            variant="secondary"
            size="sm"
            disabled={isThisPeriod}
            onClick={() => go(week ? { week: weekStart(today) } : {})}
          >
            {t("today")}
          </Button>
          <Text weight="semibold" aria-live="polite">
            {title}
          </Text>
        </Inline>
        <SegmentedControl label={t("calendarRange")}>
          <SegmentedItem
            active={!week}
            onClick={() => go({ month: week && monthKey(week) !== monthKey(today) ? new Date(week) : undefined })}
          >
            {t("month")}
          </SegmentedItem>
          <SegmentedItem
            active={Boolean(week)}
            onClick={() => go({ week: monthKey(month) === monthKey(today) ? weekStart(today) : weekStart(month) })}
          >
            {t("week")}
          </SegmentedItem>
        </SegmentedControl>
      </Inline>
      {undated > 0 && (
        <Text size="sm" tone="muted">
          {t("undatedHidden", { count: undated })}
        </Text>
      )}

      <ShowOn on={["tablet", "desktop"]}>
        <CalendarGrid
          label={title}
          locale={locale}
          days={days}
          month={week ? undefined : month.getMonth()}
          today={today}
          items={items}
          maxPerDay={week ? Number.POSITIVE_INFINITY : perDay}
          moreLabel={(count) => t("moreTasks", { count })}
          dayLabel={(date, count) => t("openDay", { date: formatLongDate(dayKey(date), locale), count })}
          selectedId={props.selectedTaskId}
          onOpenItem={props.onOpenTask}
          onOpenDay={(key) => void setDay(key === day ? null : key)}
        />
        {day && (
          <GroupSection title={formatLongDate(day, locale)} count={dayRows(day).length}>
            {dayRows(day).length ? props.list(dayRows(day)) : <Text tone="muted">{t("noTasksOnDay")}</Text>}
          </GroupSection>
        )}
      </ShowOn>
      <ShowOn on={["phone"]}>
        {agendaDays.length ? (
          agendaDays.map((key) => (
            <GroupSection
              key={key}
              title={formatLongDate(key, locale)}
              count={dayRows(key).length}
              tone={key === dayKey(today) ? "brand" : undefined}
            >
              {props.list(dayRows(key))}
            </GroupSection>
          ))
        ) : (
          <EmptyState>{week ? t("noTasksThisWeek") : t("noTasksThisMonth")}</EmptyState>
        )}
      </ShowOn>
    </Stack>
  );
}
