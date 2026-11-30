import { getRouteApi } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { zUuidv7 } from "../../api/generated/zod.gen";
import { LoadError } from "../../components/load-error";
import { Button } from "../../components/ui/button";
import {
  groupByDay,
  useAgendaClock,
  useCalendarEvent,
  useCalendars,
  useOccurrences,
  useSyncOnMount,
} from "../../lib/agenda";
import {
  addDays,
  browserTimeZone,
  isAgendaMonth,
  monthGrid,
  monthOf,
  shiftMonth,
  todayIn,
  wallClock,
  type CivilDate,
  type MonthKey,
} from "../../lib/agenda-dates";
import { ModulePage } from "../module-page";
import { AgendaStatus } from "./agenda-status";
import { EventDialog } from "./event-dialog";
import { NewEventDialog, newEventDraft, type EventDraft } from "./event-form";
import type { OpenOccurrence } from "./month-event";
import { MonthGrid } from "./month-grid";
import { useOpenEvent, useOpenOccurrence } from "./open-event";

const route = getRouteApi("/home/agenda");
const eventRoute = getRouteApi("/home/agenda/events/$eventId");
const monthFormat = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export function AgendaPage({
  onOpenEvent,
  onCreate,
  onCreateOn,
}: {
  onOpenEvent?: OpenOccurrence;
  onCreate?: () => void;
  onCreateOn?: (date: CivilDate) => void;
} = {}) {
  const now = useAgendaClock();
  const timeZone = browserTimeZone();
  const today = todayIn(timeZone, now);
  const currentMonth = monthOf(today);
  const selectedMonth = route.useSearch().month;
  const directEvent = eventRoute.useMatch({ shouldThrow: false });
  const occurrenceStart = directEvent?.search.occurrence_start ?? null;
  const { data: detail } = useCalendarEvent(
    zUuidv7.safeParse(directEvent?.params.eventId).data,
    occurrenceStart,
  );
  const start = detail?.period.start ?? occurrenceStart;
  const eventMonth =
    start && monthOf(start.length === 10 ? start : wallClock(start, timeZone).date);
  const month = directEvent
    ? isAgendaMonth(eventMonth)
      ? eventMonth
      : currentMonth
    : (selectedMonth ?? currentMonth);
  const monthHeading = useRef<HTMLHeadingElement>(null);
  const openOccurrence = useOpenOccurrence();
  const openEvent = useOpenEvent();
  const navigate = route.useNavigate();
  const goToMonth = (target: MonthKey) => navigate({ to: "/agenda", search: { month: target } });
  const previous = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  const label = monthFormat.format(new Date(`${month}-01`));
  const days = useMemo(() => monthGrid(month), [month]);
  const connection = useSyncOnMount();
  const occurrences = useOccurrences(days[0], addDays(days[41], 1), timeZone);
  const monthResults = occurrences.isPlaceholderData ? undefined : occurrences.data;
  const calendars = useCalendars();
  const status = connection.data?.status;
  const visibleOccurrences =
    status === "not_connected" || status === "not_configured"
      ? undefined
      : monthResults?.occurrences;
  const schedule = useMemo(
    () => groupByDay(visibleOccurrences ?? [], days, timeZone),
    [visibleOccurrences, days, timeZone],
  );
  const [draft, setDraft] = useState<EventDraft>();
  const createTrigger = useRef<HTMLElement | null>(null);
  const writable = calendars.data?.filter((calendar) => calendar.writable) ?? [];
  const canCreate = status === "connected" && writable.length > 0;
  const noWritableCalendars = calendars.isSuccess && writable.length === 0;
  const createOn = (date?: CivilDate) => {
    createTrigger.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const openedAt = new Date();
    setDraft(newEventDraft(date ?? todayIn(timeZone, openedAt), openedAt, timeZone, writable));
  };
  const colors = new Map(calendars.data?.map(({ id, color }) => [id, color]));

  return (
    <ModulePage title="Agenda" demo={false} settingsHref="/agenda/settings">
      <div className="flex flex-wrap items-center gap-[1ch]">
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label="Previous month"
          disabled={!isAgendaMonth(previous)}
          onClick={() => void goToMonth(previous)}
        >
          <ChevronLeft />
        </Button>
        <h3 ref={monthHeading} tabIndex={-1} className="min-w-[15ch] text-center font-bold">
          {label}
        </h3>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          aria-label="Next month"
          disabled={!isAgendaMonth(next)}
          onClick={() => void goToMonth(next)}
        >
          <ChevronRight />
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void goToMonth(currentMonth)}
        >
          Today
        </Button>
        <Button
          type="button"
          size="sm"
          className="ml-auto"
          disabled={!onCreate && !canCreate}
          aria-describedby={noWritableCalendars ? "agenda-create-hint" : undefined}
          onClick={onCreate ?? (() => createOn())}
        >
          <Plus />
          New event
        </Button>
      </div>
      {noWritableCalendars && (
        <p id="agenda-create-hint" className="text-right text-xs text-muted-foreground">
          No calendar allows new events.
        </p>
      )}
      {connection.isPending && <p role="status">Loading Google Calendar connection...</p>}
      {connection.isError && (
        <LoadError error={connection.error} onRetry={() => void connection.refetch()} />
      )}
      {connection.data && (
        <AgendaStatus connection={connection.data} incomplete={monthResults?.incomplete} />
      )}
      {(occurrences.isPending || occurrences.isPlaceholderData) && (
        <p role="status">Loading events...</p>
      )}
      {occurrences.isError && (
        <LoadError error={occurrences.error} onRetry={() => void occurrences.refetch()} />
      )}
      {calendars.isError && (
        <LoadError error={calendars.error} onRetry={() => void calendars.refetch()} />
      )}
      <MonthGrid
        month={month}
        label={label}
        today={today}
        schedule={schedule}
        timeZone={timeZone}
        colors={colors}
        onOpenEvent={onOpenEvent ?? openOccurrence}
        onCreateOn={onCreateOn ?? (canCreate ? createOn : undefined)}
      />
      {draft && (
        <NewEventDialog
          initial={draft}
          calendars={writable}
          timeZone={timeZone}
          onCancel={() => setDraft(undefined)}
          onCreated={async ({ event_id, period }) => {
            const day = period.all_day ? period.start : wallClock(period.start, timeZone).date;
            const eventMonth = monthOf(day);
            if ((day < days[0] || day > days[41]) && isAgendaMonth(eventMonth))
              await goToMonth(eventMonth);
            openEvent({ eventId: event_id, occurrenceStart: null });
          }}
          returnFocus={() => createTrigger.current?.focus()}
        />
      )}
      {directEvent && (
        <EventDialog
          key={`${directEvent.params.eventId}:${occurrenceStart ?? ""}`}
          eventId={directEvent.params.eventId}
          occurrenceStart={occurrenceStart}
          onClose={(replace) => void navigate({ to: "/agenda", search: { month }, replace })}
          returnFocus={() => monthHeading.current?.focus()}
        />
      )}
    </ModulePage>
  );
}
