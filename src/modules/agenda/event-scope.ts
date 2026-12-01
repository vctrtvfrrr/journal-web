import type {
  CalendarEvent,
  CalendarEventScope,
  CalendarSeries,
  UpdateCalendarEventData,
} from "../../api/generated";

export type EventScope = "single" | CalendarEventScope;
export type EventAction = "edit" | "delete";
export type EventTarget = {
  fields: CalendarEvent | CalendarSeries;
  query: UpdateCalendarEventData["query"];
};

export function eventTarget(event: CalendarEvent, scope: EventScope): EventTarget | undefined {
  if (scope === "series") {
    const { series } = event;
    if (series) return { fields: series, query: { scope, version: series.version } };
  } else if (scope === "occurrence") {
    const { occurrence_start, version } = event;
    if (occurrence_start) return { fields: event, query: { scope, occurrence_start, version } };
  } else if (!event.occurrence_start && !event.series) {
    return { fields: event, query: { version: event.version } };
  }
}

export function eventScopes(event: CalendarEvent | undefined, action: EventAction): EventScope[] {
  if (!event) return [];
  const scopes: EventScope[] =
    event.series || event.occurrence_start ? ["occurrence", "series"] : ["single"];
  return scopes.filter((scope) => eventTarget(event, scope)?.fields[`can_${action}`]);
}
