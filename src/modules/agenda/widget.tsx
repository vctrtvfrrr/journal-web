import { useMemo, type CSSProperties } from "react";
import type { CalendarOccurrence } from "../../api/generated";
import { LoadError } from "../../components/load-error";
import {
  groupByDay,
  occurrenceKey,
  useAgendaClock,
  useCalendars,
  useOccurrences,
  useSyncOnMount,
} from "../../lib/agenda";
import {
  addDays,
  browserTimeZone,
  civilDays,
  formatTimeRange,
  todayIn,
} from "../../lib/agenda-dates";
import { cn } from "../../lib/utils";
import { AgendaStatus } from "./agenda-status";
import { useOpenOccurrence } from "./open-event";

type OpenOccurrence = (occurrence: CalendarOccurrence) => void;

const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });

function NowRule() {
  return (
    <div role="separator" aria-label="Now" className="flex items-center">
      <span className="size-2 rounded-full bg-red" />
      <span className="h-0.5 flex-1 bg-red" />
    </div>
  );
}

function ScheduleEvent({
  occurrence,
  timeZone,
  color,
  onOpen,
}: {
  occurrence: CalendarOccurrence;
  timeZone: string;
  color?: string;
  onOpen: OpenOccurrence;
}) {
  const { period, title } = occurrence;
  const time = formatTimeRange(period, timeZone);

  return (
    <button
      type="button"
      aria-label={`${title}, ${time}`}
      title={title}
      onClick={(event) => {
        event.currentTarget.focus();
        onOpen(occurrence);
      }}
      style={{ "--calendar-color": color ?? "var(--border-strong)" } as CSSProperties}
      className={cn(
        "grid min-w-0 border-l-[3px] border-l-(--calendar-color) px-[1ch] py-0.5 text-left",
        "enabled:cursor-pointer enabled:hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
        period.all_day
          ? "bg-[color-mix(in_oklab,var(--calendar-color)_18%,transparent)]"
          : "border-b border-b-border [border-bottom-style:dashed]",
      )}
    >
      <span className="truncate">{title}</span>
      {!period.all_day && <span className="text-xs text-muted-foreground">{time}</span>}
    </button>
  );
}

export function Widget({ onOpen }: { onOpen?: OpenOccurrence } = {}) {
  const openOccurrence = useOpenOccurrence();
  const now = useAgendaClock();
  const timeZone = browserTimeZone();
  const today = todayIn(timeZone, now);
  const to = addDays(today, 15);
  const connection = useSyncOnMount();
  const occurrences = useOccurrences(today, to, timeZone);
  const calendars = useCalendars();
  const status = connection.data?.status;
  const visibleOccurrences =
    status === "not_connected" || status === "not_configured"
      ? undefined
      : occurrences.data?.occurrences;
  const colors = new Map(calendars.data?.map(({ id, color }) => [id, color]));
  const schedule = useMemo(
    () =>
      groupByDay(visibleOccurrences ?? [], civilDays(today, to), timeZone).filter(
        ({ allDay, timed }) => allDay.length > 0 || timed.length > 0,
      ),
    [visibleOccurrences, today, to, timeZone],
  );

  const row = (occurrence: CalendarOccurrence) => (
    <ScheduleEvent
      key={occurrenceKey(occurrence)}
      occurrence={occurrence}
      timeZone={timeZone}
      color={colors.get(occurrence.calendar_id)}
      onOpen={onOpen ?? openOccurrence}
    />
  );

  return (
    <div className="grid min-w-0 gap-2">
      {connection.isPending && <p role="status">Loading Google Calendar connection...</p>}
      {connection.isError && (
        <LoadError error={connection.error} onRetry={() => void connection.refetch()} />
      )}
      {connection.data && (
        <AgendaStatus connection={connection.data} incomplete={occurrences.data?.incomplete} />
      )}
      {occurrences.isPending && <p role="status">Loading events...</p>}
      {occurrences.isError && (
        <LoadError error={occurrences.error} onRetry={() => void occurrences.refetch()} />
      )}
      {calendars.isError && (
        <LoadError error={calendars.error} onRetry={() => void calendars.refetch()} />
      )}
      {occurrences.data && schedule.length === 0 && (
        <p className="text-muted-foreground">No events in the next 14 days</p>
      )}
      {schedule.length > 0 && (
        <ul aria-label="Schedule" className="grid min-w-0 gap-3">
          {schedule.map(({ date, allDay, timed }) => {
            const isToday = date === today;
            const next = isToday
              ? timed.findIndex(({ period }) => Date.parse(period.start) > now.getTime())
              : -1;
            const rows = timed.map(row);
            if (isToday && rows.length > 0)
              rows.splice(next === -1 ? rows.length : next, 0, <NowRule key="now" />);
            return (
              <li key={date} className="grid grid-cols-[4ch_minmax(0,1fr)] gap-x-[1ch]">
                <time
                  dateTime={date}
                  aria-current={isToday ? "date" : undefined}
                  className={cn("leading-tight", isToday && "text-accent-ink")}
                >
                  <span className="block text-xs">{weekday.format(new Date(date))}</span>
                  <strong>{Number(date.slice(-2))}</strong>
                </time>
                <div className="grid min-w-0">
                  {allDay.map(row)}
                  {rows}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
