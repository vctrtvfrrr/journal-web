import { getRouteApi, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import type { CalendarPeriod } from "../../api/generated";
import { zUuidv7 } from "../../api/generated/zod.gen";
import { LoadError } from "../../components/load-error";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../components/ui/dialog";
import { toast } from "../../components/ui/sonner";
import { useCalendarEvent, useCalendars } from "../../lib/agenda";
import { addDays, browserTimeZone, formatTimeRange, wallClock } from "../../lib/agenda-dates";
import { isProblem } from "../../lib/problem";

const agendaEventRoute = getRouteApi("/home/agenda/events/$eventId");
const dayFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

function formatPeriod(period: CalendarPeriod, timeZone: string) {
  const formatDate = (date: string) => dayFormat.format(new Date(date));
  if (period.all_day) {
    const lastDay = addDays(period.end, -1);
    const start = formatDate(period.start);
    return `${period.start === lastDay ? start : `${start} – ${formatDate(lastDay)}`} · All day`;
  }
  const start = wallClock(period.start, timeZone);
  const end = wallClock(period.end, timeZone);
  return start.date === end.date
    ? `${formatDate(start.date)} · ${formatTimeRange(period, timeZone)}`
    : `${formatDate(start.date)} ${start.time} – ${formatDate(end.date)} ${end.time}`;
}

function googleCalendarLink(value: string | null) {
  if (!value) return undefined;
  const link = URL.parse(value);
  if (link?.protocol !== "https:") return undefined;
  if (link.hostname === "calendar.google.com") return link.href;
  if (link.hostname === "www.google.com" && link.pathname.startsWith("/calendar/"))
    return link.href;
}

export function EventDialog({
  eventId,
  occurrenceStart,
  onClose,
  returnFocus,
}: {
  eventId: string;
  occurrenceStart: string | null;
  onClose: (replace?: boolean) => void;
  returnFocus?: () => void;
}) {
  const id = zUuidv7.safeParse(eventId).data;
  const event = useCalendarEvent(id, occurrenceStart);
  const detail = event.data;
  const calendars = useCalendars();
  const calendar = calendars.data?.find(({ id }) => id === detail?.calendar_id);
  const googleLink = googleCalendarLink(detail?.html_link ?? null);
  const canEdit = detail?.can_edit || detail?.series?.can_edit;
  const canDelete = detail?.can_delete || detail?.series?.can_delete;
  const trigger = useRef<HTMLElement | null>(null);
  const dismissed = useRef(false);
  const missing = !id || (isProblem(event.error) && event.error.status === 404);

  useEffect(() => {
    if (!missing || dismissed.current) return;
    dismissed.current = true;
    toast.error("This event is no longer available.");
    onClose(true);
  }, [missing, onClose]);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        label="Event"
        aria-describedby={undefined}
        onOpenAutoFocus={() => {
          trigger.current =
            document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (returnFocus) returnFocus();
          else if (trigger.current?.isConnected) trigger.current.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle className="wrap-anywhere">{detail?.title ?? "Event"}</DialogTitle>
        </DialogHeader>
        {event.isPending && !missing && <p role="status">Loading event...</p>}
        {event.isError && !missing && (
          <LoadError error={event.error} onRetry={() => void event.refetch()} />
        )}
        {detail && !missing && (
          <div className="grid max-h-[60dvh] gap-2 overflow-y-auto wrap-anywhere">
            <p>{formatPeriod(detail.period, browserTimeZone())}</p>
            {calendar && (
              <p className="flex items-center gap-[1ch]">
                <span
                  aria-hidden
                  className="size-2.5 shrink-0 border border-border-strong"
                  style={{ backgroundColor: calendar.color }}
                />
                {calendar.name}
              </p>
            )}
            {detail.location && <p>{detail.location}</p>}
            {detail.series && <p className="text-muted-foreground">Repeats</p>}
            {detail.description && <p className="whitespace-pre-wrap">{detail.description}</p>}
            {googleLink && (
              <a
                className="justify-self-start text-accent-ink underline"
                href={googleLink}
                target="_blank"
                rel="noreferrer"
              >
                Open in Google Calendar
              </a>
            )}
          </div>
        )}
        {(canEdit || canDelete) && !missing && (
          <DialogFooter>
            {canEdit && (
              <Button type="button" variant="outline" size="sm" disabled>
                Edit
              </Button>
            )}
            {canDelete && (
              <Button type="button" variant="destructive" size="sm" disabled>
                Delete
              </Button>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function AgendaEventOverlay() {
  const { event, occurrence_start } = useSearch({ from: "/home" });
  const directEvent = agendaEventRoute.useMatch({ shouldThrow: false });
  const navigate = useNavigate();
  if (!event || directEvent) return null;

  return (
    <EventDialog
      key={`${event}:${occurrence_start ?? ""}`}
      eventId={event}
      occurrenceStart={occurrence_start ?? null}
      onClose={(replace) =>
        void navigate({
          to: ".",
          search: (previous) => ({ ...previous, event: undefined, occurrence_start: undefined }),
          replace,
        })
      }
    />
  );
}
