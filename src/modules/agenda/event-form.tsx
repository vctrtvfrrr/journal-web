import { useEffect, useId, useRef, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { ZodError } from "zod";
import type { Calendar, CalendarEvent, CalendarPeriod } from "../../api/generated";
import { zAllDayPeriod } from "../../api/generated/zod.gen";
import { ErrorText, Field } from "../../components/field";
import { Button } from "../../components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "../../components/ui/dialog";
import { Input, Textarea } from "../../components/ui/input";
import { useCreateEvent } from "../../lib/agenda";
import {
  addDays,
  nextFullHour,
  todayIn,
  zonedInstant,
  type CivilDate,
} from "../../lib/agenda-dates";
import { apiTrim } from "../../lib/api-trim";
import { describeError } from "../../lib/problem";

export function newEventDraft(date: CivilDate, now: Date, timeZone: string, calendars: Calendar[]) {
  const startTime = (date === todayIn(timeZone, now) ? nextFullHour(now, timeZone) : "09:00") ?? "";
  const endHour = startTime ? Number(startTime.slice(0, 2)) + 1 : 0;
  return {
    title: "",
    calendarId: calendars.find((calendar) => calendar.primary)?.id ?? calendars[0]?.id ?? "",
    allDay: false,
    startDate: date,
    startTime,
    endDate: endHour === 24 ? addDays(date, 1) : date,
    endTime: startTime ? `${String(endHour % 24).padStart(2, "0")}:00` : "",
    location: "",
    description: "",
  };
}

export type EventDraft = ReturnType<typeof newEventDraft>;
export type EventFormIssue = { field: keyof EventDraft; message: string };

export function readEventPeriod(
  { allDay, startDate, startTime, endDate, endTime }: EventDraft,
  timeZone: string,
  unchanged: { start?: string; end?: string } = {},
): { period: CalendarPeriod } | EventFormIssue {
  if (!zAllDayPeriod.shape.start.safeParse(startDate).success)
    return { field: "startDate", message: "Enter a valid start date." };
  if (!zAllDayPeriod.shape.end.safeParse(endDate).success)
    return { field: "endDate", message: "Enter a valid end date." };
  if (allDay) {
    if (endDate < startDate) return { field: "endDate", message: "End must be after start." };
    return { period: { all_day: true, start: startDate, end: addDays(endDate, 1) } };
  }
  const start = unchanged.start
    ? { instant: unchanged.start }
    : zonedInstant(startDate, startTime, timeZone);
  if ("problem" in start)
    return { field: "startTime", message: timeProblem(start.problem, timeZone) };
  const end = unchanged.end ? { instant: unchanged.end } : zonedInstant(endDate, endTime, timeZone);
  if ("problem" in end) return { field: "endTime", message: timeProblem(end.problem, timeZone) };
  if (Date.parse(end.instant) <= Date.parse(start.instant))
    return { field: "endTime", message: "End must be after start." };
  return {
    period: { all_day: false, start: start.instant, end: end.instant, time_zone: timeZone },
  };
}

function timeProblem(problem: "gap" | "ambiguous", timeZone: string) {
  return problem === "gap"
    ? `This time doesn't exist in ${timeZone} on that day.`
    : `This time happens twice in ${timeZone} on that day. Pick another time.`;
}

export function EventForm({
  initial,
  calendars,
  showPeriod = true,
  requireTitle = true,
  saveDisabled = false,
  feedback,
  onCancel,
  onSave,
}: {
  initial: EventDraft;
  calendars?: Calendar[];
  showPeriod?: boolean;
  requireTitle?: boolean;
  saveDisabled?: boolean;
  feedback?: ReactNode;
  onCancel: () => void;
  onSave: (draft: EventDraft) => Promise<EventFormIssue | void>;
}) {
  const id = useId();
  const form = useForm({ defaultValues: initial });
  const { getValues, reset, setValue } = form;
  const previousInitial = useRef(initial);
  useEffect(() => {
    const previous = previousInitial.current;
    if (previous === initial) return;
    const draft = getValues();
    previousInitial.current = initial;
    reset(initial);
    for (const field of Object.keys(draft) as (keyof EventDraft)[]) {
      if (draft[field] !== previous[field]) setValue(field, draft[field]);
    }
  }, [getValues, initial, reset, setValue]);
  const allDay = useWatch({ control: form.control, name: "allDay" });
  const calendarId = useWatch({ control: form.control, name: "calendarId" });
  const selectedCalendar = calendars?.some(({ id }) => id === calendarId);
  const { errors, isSubmitting } = form.formState;
  const saving = useRef(false);
  const showIssue = ({ field, message }: EventFormIssue) =>
    form.setError(field, { message }, { shouldFocus: true });
  const submit = form.handleSubmit(async (draft) => {
    try {
      const issue = await onSave(draft);
      if (issue) showIssue(issue);
    } catch (error) {
      const issue = error instanceof ZodError ? error.issues[0] : undefined;
      switch (issue?.path[0]) {
        case "title":
        case "location":
        case "description":
          showIssue({ field: issue.path[0], message: issue.message });
          break;
        case "calendar_id":
          showIssue({ field: "calendarId", message: "Choose a calendar." });
          break;
        default:
          form.setError("root", { message: issue?.message ?? describeError(error) });
      }
    }
  });

  return (
    <form
      className="grid gap-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (saving.current || saveDisabled) return;
        saving.current = true;
        void submit(event).finally(() => {
          saving.current = false;
        });
      }}
    >
      <Field label="Title" htmlFor={`${id}-title`} error={errors.title?.message}>
        <Input
          id={`${id}-title`}
          required={requireTitle}
          aria-invalid={!!errors.title}
          {...form.register("title", {
            required: requireTitle ? "Enter a title." : false,
            setValueAs: apiTrim,
          })}
        />
      </Field>
      {calendars && (
        <Field label="Calendar" htmlFor={`${id}-calendar`} error={errors.calendarId?.message}>
          <select
            id={`${id}-calendar`}
            className="h-7 min-w-0 border border-border-strong bg-background px-[1ch] focus-visible:border-accent aria-invalid:border-red"
            value={selectedCalendar ? calendarId : ""}
            aria-invalid={!!errors.calendarId}
            {...form.register("calendarId")}
          >
            {!selectedCalendar && (
              <option value="" disabled>
                Choose a calendar
              </option>
            )}
            {calendars.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {showPeriod && (
        <>
          <label className="flex items-center gap-[1ch]">
            <input
              type="checkbox"
              {...form.register("allDay", {
                onChange: (event) => {
                  const { startDate, endDate, endTime } = form.getValues();
                  if (endTime !== "00:00" || !zAllDayPeriod.shape.end.safeParse(endDate).success)
                    return;
                  // A timed Event ending at midnight occupies only the preceding day.
                  if (event.target.checked) {
                    if (endDate > startDate) form.setValue("endDate", addDays(endDate, -1));
                  } else {
                    form.setValue("endDate", addDays(endDate, 1));
                  }
                },
              })}
            />
            All day
          </label>
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
            <Field
              label="Start date"
              htmlFor={`${id}-start-date`}
              error={errors.startDate?.message}
            >
              <Input
                id={`${id}-start-date`}
                type="date"
                required
                aria-invalid={!!errors.startDate}
                {...form.register("startDate", { required: "Start date is required." })}
              />
            </Field>
            {!allDay && (
              <Field
                label="Start time"
                htmlFor={`${id}-start-time`}
                error={errors.startTime?.message}
              >
                <Input
                  id={`${id}-start-time`}
                  type="time"
                  required
                  aria-invalid={!!errors.startTime}
                  {...form.register("startTime", { required: "Start time is required." })}
                />
              </Field>
            )}
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
            <Field label="End date" htmlFor={`${id}-end-date`} error={errors.endDate?.message}>
              <Input
                id={`${id}-end-date`}
                type="date"
                required
                aria-invalid={!!errors.endDate}
                {...form.register("endDate", { required: "End date is required." })}
              />
            </Field>
            {!allDay && (
              <Field label="End time" htmlFor={`${id}-end-time`} error={errors.endTime?.message}>
                <Input
                  id={`${id}-end-time`}
                  type="time"
                  required
                  aria-invalid={!!errors.endTime}
                  {...form.register("endTime", { required: "End time is required." })}
                />
              </Field>
            )}
          </div>
        </>
      )}
      <Field label="Location" htmlFor={`${id}-location`} error={errors.location?.message}>
        <Input
          id={`${id}-location`}
          aria-invalid={!!errors.location}
          {...form.register("location", { setValueAs: apiTrim })}
        />
      </Field>
      <Field label="Description" htmlFor={`${id}-description`} error={errors.description?.message}>
        <Textarea
          id={`${id}-description`}
          aria-invalid={!!errors.description}
          {...form.register("description", { setValueAs: apiTrim })}
        />
      </Field>
      {errors.root?.message && (
        <div role="alert">
          <ErrorText>{errors.root.message}</ErrorText>
        </div>
      )}
      {feedback}
      <DialogFooter>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={onCancel}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={isSubmitting || saveDisabled}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

export function NewEventDialog({
  initial,
  calendars,
  timeZone,
  onCancel,
  onCreated,
  returnFocus,
}: {
  initial: EventDraft;
  calendars: Calendar[];
  timeZone: string;
  onCancel: () => void;
  onCreated: (event: CalendarEvent) => void;
  returnFocus: () => void;
}) {
  const create = useCreateEvent();
  const confirmed = useRef<CalendarEvent>(undefined);
  const close = () => {
    if (!create.isPending) onCancel();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        label="New event"
        aria-describedby={undefined}
        className="max-h-[calc(100dvh-2rem)]"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus();
          if (confirmed.current) {
            const saved = confirmed.current;
            confirmed.current = undefined;
            onCreated(saved);
          }
        }}
      >
        <DialogTitle className="sr-only">New event</DialogTitle>
        <div className="min-h-0 overflow-y-auto">
          <EventForm
            initial={initial}
            calendars={calendars}
            onCancel={close}
            onSave={async (draft) => {
              if (!calendars.some(({ id }) => id === draft.calendarId))
                return {
                  field: "calendarId",
                  message: "Choose a calendar that allows new events.",
                };
              const result = readEventPeriod(draft, timeZone);
              if ("field" in result) return result;
              confirmed.current = await create.submit({
                calendar_id: draft.calendarId,
                title: draft.title,
                location: draft.location || undefined,
                description: draft.description || undefined,
                period: result.period,
              });
              onCancel();
            }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
