import type { CalendarOccurrence } from "../../api/generated";
import { useHomeSearch } from "../../lib/home-search";

type EventTarget = {
  eventId: string;
  occurrenceStart: string | null;
};

export function useOpenEvent() {
  const [, changeSearch] = useHomeSearch();
  return ({ eventId, occurrenceStart }: EventTarget) =>
    void changeSearch({ event: eventId, occurrence_start: occurrenceStart ?? undefined });
}

export function useOpenOccurrence() {
  const openEvent = useOpenEvent();
  return ({ event_id, occurrence_start }: CalendarOccurrence) =>
    openEvent({ eventId: event_id, occurrenceStart: occurrence_start });
}
