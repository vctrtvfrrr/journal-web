import { useMemo, useState } from "react";
import type {
  CalendarEvent,
  CalendarEventChanges,
  UpdateCalendarEventData,
} from "../../api/generated";
import { zCalendarEventChanges } from "../../api/generated/zod.gen";
import { ErrorText } from "../../components/field";
import { Button } from "../../components/ui/button";
import { addDays, wallClock } from "../../lib/agenda-dates";
import { apiTrim } from "../../lib/api-trim";
import { describeError, isProblem } from "../../lib/problem";
import { EventForm, readEventPeriod, type EventDraft } from "./event-form";
import { eventTarget, type EventScope } from "./event-scope";

function eventDraft(event: CalendarEvent, scope: EventScope, timeZone: string): EventDraft {
  const { period } = event;
  const start = period.all_day
    ? { date: period.start, time: "09:00" }
    : wallClock(period.start, timeZone);
  const end = period.all_day
    ? { date: addDays(period.end, -1), time: "10:00" }
    : wallClock(period.end, timeZone);
  const fields = eventTarget(event, scope)?.fields ?? event;
  return {
    calendarId: event.calendar_id,
    title: fields.title,
    location: fields.location ?? "",
    description: fields.description ?? "",
    allDay: period.all_day,
    startDate: start.date,
    startTime: start.time,
    endDate: end.date,
    endTime: end.time,
  };
}

export function EventEditor({
  event,
  scope,
  timeZone,
  onCancel,
  onUpdate,
  onReload,
  onMissing,
}: {
  event: CalendarEvent;
  scope: EventScope;
  timeZone: string;
  onCancel: () => void;
  onUpdate: (
    request: Pick<UpdateCalendarEventData, "path" | "query" | "body">,
  ) => Promise<CalendarEvent>;
  onReload: () => Promise<CalendarEvent>;
  onMissing: () => void;
}) {
  const [baseline, setBaseline] = useState(event);
  const [conflict, setConflict] = useState<string>();
  const [reloading, setReloading] = useState(false);
  const initial = useMemo(() => eventDraft(baseline, scope, timeZone), [baseline, scope, timeZone]);
  const target = eventTarget(baseline, scope);
  const canEdit = target?.fields.can_edit;
  const reload = async () => {
    setReloading(true);
    try {
      setBaseline(await onReload());
      setConflict(undefined);
    } catch (error) {
      if (isProblem(error) && error.status === 404) onMissing();
      else setConflict(describeError(error));
    } finally {
      setReloading(false);
    }
  };

  return (
    <EventForm
      initial={initial}
      showPeriod={scope !== "series"}
      requireTitle={!!apiTrim(initial.title)}
      saveDisabled={!!conflict || !canEdit}
      feedback={
        conflict ? (
          <div className="grid justify-items-start gap-2">
            <div role="alert">
              <ErrorText>{conflict}</ErrorText>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={reloading}
              onClick={() => void reload()}
            >
              Reload
            </Button>
          </div>
        ) : (
          !canEdit && (
            <div role="alert">
              <ErrorText>You can no longer edit this event.</ErrorText>
            </div>
          )
        )
      }
      onCancel={onCancel}
      onSave={async (draft) => {
        if (!target || !canEdit) return;
        const changes: CalendarEventChanges = {};
        if (apiTrim(draft.title) !== apiTrim(initial.title)) changes.title = draft.title;
        if (apiTrim(draft.location) !== apiTrim(initial.location))
          changes.location = draft.location || null;
        if (apiTrim(draft.description) !== apiTrim(initial.description))
          changes.description = draft.description || null;
        const startChanged =
          draft.startDate !== initial.startDate ||
          (!draft.allDay && draft.startTime !== initial.startTime);
        const endChanged =
          draft.endDate !== initial.endDate || (!draft.allDay && draft.endTime !== initial.endTime);
        if (scope !== "series" && (draft.allDay !== initial.allDay || startChanged || endChanged)) {
          const timed = baseline.period.all_day ? undefined : baseline.period;
          const result = readEventPeriod(draft, timeZone, {
            start: startChanged ? undefined : timed?.start,
            end: endChanged ? undefined : timed?.end,
          });
          if ("field" in result) return result;
          changes.period = result.period;
        }
        if (Object.keys(changes).length === 0) {
          onCancel();
          return;
        }
        try {
          await onUpdate({
            path: { id: baseline.event_id },
            query: target.query,
            body: zCalendarEventChanges.parse(changes),
          });
        } catch (error) {
          if (isProblem(error) && error.status === 409) setConflict(error.detail);
          else if (isProblem(error) && error.status === 404) onMissing();
          else throw error;
        }
      }}
    />
  );
}
