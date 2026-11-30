import { useNavigate } from "@tanstack/react-router";
import type { CalendarOccurrence } from "../../api/generated";

type EventTarget = {
  eventId: string;
  occurrenceStart: string | null;
};

export function agendaEventMask(eventId: string, occurrence_start?: string) {
  return {
    to: "/agenda/events/$eventId",
    params: { eventId },
    // The public URL needs only the event identity, independent of the background page.
    search: { occurrence_start, q: undefined, from: undefined, to: undefined, anchor: undefined },
    unmaskOnReload: true,
  } as const;
}

export function useOpenEvent() {
  const navigate = useNavigate();
  return ({ eventId, occurrenceStart }: EventTarget) => {
    const occurrence_start = occurrenceStart ?? undefined;
    void navigate({
      to: ".",
      search: (previous) => ({ ...previous, event: eventId, occurrence_start }),
      mask: agendaEventMask(eventId, occurrence_start),
    });
  };
}

export function useOpenOccurrence() {
  const openEvent = useOpenEvent();
  return ({ event_id, occurrence_start }: CalendarOccurrence) =>
    openEvent({ eventId: event_id, occurrenceStart: occurrence_start });
}
