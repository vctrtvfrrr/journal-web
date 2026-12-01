import { getRouteApi } from "@tanstack/react-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CalendarPeriod } from "../../api/generated";
import { zUuidv7 } from "../../api/generated/zod.gen";
import { ConfirmDialog } from "../../components/confirm-dialog";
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
import {
  eventDisplayTitle,
  useCalendarEvent,
  useCalendars,
  useDeleteEvent,
  useUpdateEvent,
} from "../../lib/agenda";
import { addDays, browserTimeZone, formatTimeRange, wallClock } from "../../lib/agenda-dates";
import { useHomeSearch } from "../../lib/home-search";
import { isProblem } from "../../lib/problem";
import { EventEditor } from "./event-editor";
import {
  eventScopes,
  eventTarget,
  type EventAction,
  type EventScope,
  type EventTarget,
} from "./event-scope";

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

type EventView =
  | { action: EventAction; scope: "choose" }
  | { action: "edit"; scope: EventScope }
  | { action: "delete"; scope: EventScope; target: EventTarget };

const scopeLabels = { single: "This event", occurrence: "This event", series: "All events" };
const deleteTitles = {
  single: "Delete event?",
  occurrence: "Delete this event?",
  series: "Delete all events?",
};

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
  const editScopes = eventScopes(detail, "edit");
  const deleteScopes = eventScopes(detail, "delete");
  const trigger = useRef<HTMLElement | null>(null);
  const mounted = useRef(false);
  const dismissed = useRef(false);
  const [view, setView] = useState<EventView>();
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const closeAfterWrite = () => {
    if (!mounted.current) return;
    dismissed.current = true;
    onClose(true);
  };
  const update = useUpdateEvent(closeAfterWrite);
  const remove = useDeleteEvent(closeAfterWrite);
  const edit = view?.action === "edit" && view.scope !== "choose" ? view : undefined;
  const confirmation = view?.action === "delete" && view.scope !== "choose" ? view : undefined;
  const choosing = view?.scope === "choose" ? view.action : undefined;
  const missing = !id || (isProblem(event.error) && event.error.status === 404);
  const closeMissing = useCallback(() => {
    if (!mounted.current || dismissed.current) return;
    dismissed.current = true;
    toast.error("This event is no longer available.");
    onClose(true);
  }, [onClose]);

  useEffect(() => {
    if (missing && !edit && !confirmation) closeMissing();
  }, [missing, edit, confirmation, closeMissing]);

  const selectScope = (action: EventAction, scope: EventScope) => {
    if (!detail) return;
    const target = eventTarget(detail, scope);
    if (action === "edit") setView({ action, scope });
    else if (target?.fields.can_delete) setView({ action, scope, target });
  };
  const startAction = (action: EventAction) => {
    if (detail?.series || detail?.occurrence_start) setView({ action, scope: "choose" });
    else selectScope(action, "single");
  };
  const cancelAction = () => {
    if (!update.isPending && !remove.isPending) setView(undefined);
  };
  const title = choosing
    ? choosing === "edit"
      ? "Edit this event or all events?"
      : "Delete this event or all events?"
    : edit
      ? "Edit event"
      : detail
        ? eventDisplayTitle(detail.title)
        : "Event";

  return (
    <Dialog open onOpenChange={(open) => !open && (view ? cancelAction() : onClose())}>
      <DialogContent
        label={edit ? "Edit event" : "Event"}
        aria-describedby={undefined}
        className="max-h-[calc(100dvh-2rem)]"
        showCloseButton={!update.isPending}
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
          <DialogTitle className="wrap-anywhere">{title}</DialogTitle>
        </DialogHeader>
        {choosing && !missing ? (
          <DialogFooter>
            <Button type="button" size="sm" variant="outline" onClick={cancelAction}>
              Cancel
            </Button>
            {(choosing === "edit" ? editScopes : deleteScopes).map((scope) => (
              <Button
                type="button"
                size="sm"
                key={scope}
                onClick={() => selectScope(choosing, scope)}
              >
                {scopeLabels[scope]}
              </Button>
            ))}
          </DialogFooter>
        ) : edit && detail ? (
          <div className="min-h-0 overflow-y-auto">
            <EventEditor
              event={detail}
              scope={edit.scope}
              timeZone={browserTimeZone()}
              onCancel={cancelAction}
              onUpdate={update.mutateAsync}
              onMissing={closeMissing}
              onReload={async () => (await event.refetch({ throwOnError: true })).data!}
            />
          </div>
        ) : (
          <>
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
            {(editScopes.length > 0 || deleteScopes.length > 0) && !missing && (
              <DialogFooter>
                {editScopes.length > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => startAction("edit")}
                  >
                    Edit
                  </Button>
                )}
                {deleteScopes.length > 0 && (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={() => startAction("delete")}
                  >
                    Delete
                  </Button>
                )}
              </DialogFooter>
            )}
          </>
        )}
        {confirmation && id && (
          <ConfirmDialog
            open
            onOpenChange={(open) => !open && cancelAction()}
            title={deleteTitles[confirmation.scope]}
            description={`${confirmation.scope === "series" ? "All events in " : ""}"${eventDisplayTitle(confirmation.target.fields.title)}" will be deleted from Google Calendar.`}
            confirmLabel="Delete"
            status={remove}
            onConfirm={() =>
              remove.mutate(
                { path: { id }, query: confirmation.target.query },
                {
                  onError: (error) => {
                    if (isProblem(error) && error.status === 404) closeMissing();
                  },
                },
              )
            }
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

export function AgendaEventOverlay() {
  const [{ event, occurrence_start }, changeSearch] = useHomeSearch();
  const directEvent = agendaEventRoute.useMatch({ shouldThrow: false });
  if (!event || directEvent) return null;

  return (
    <EventDialog
      key={`${event}:${occurrence_start ?? ""}`}
      eventId={event}
      occurrenceStart={occurrence_start ?? null}
      onClose={(replace) =>
        void changeSearch({ event: undefined, occurrence_start: undefined }, replace)
      }
    />
  );
}
