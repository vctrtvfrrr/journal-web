import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { CalendarConnection, CalendarOccurrence } from "../api/generated";
import {
  authorizeCalendarConnectionMutation,
  deleteCalendarConnectionMutation,
  getCalendarConnectionOptions,
  getCalendarEventOptions,
  listCalendarOccurrencesOptions,
  listCalendarsOptions,
  syncCalendarsMutation,
} from "../api/generated/@tanstack/react-query.gen";
import { getCalendarConnection } from "../api/generated/sdk.gen";
import { addDays, browserTimeZone, occurrenceDays, type CivilDate } from "./agenda-dates";

const REFRESH_INTERVAL = 5 * 60_000;

export function useCalendarConnection() {
  const options = getCalendarConnectionOptions();
  return useQuery({
    ...options,
    queryFn: async ({ client, signal }) => {
      const { data } = await getCalendarConnection({ signal, throwOnError: true });
      const previous = client.getQueryData(options.queryKey);
      if (syncChangedSnapshot(previous, data)) void invalidateAgenda(client, { connection: false });
      return data;
    },
    meta: { handledByRoute: true },
    refetchInterval: ({ state }) => (state.data?.sync_in_progress ? 2_000 : REFRESH_INTERVAL),
  });
}

function syncChangedSnapshot(
  previous: CalendarConnection | undefined,
  current: CalendarConnection,
) {
  if (!previous) return false;
  if (previous.status !== current.status) return true;
  return (
    !current.sync_in_progress &&
    (previous.sync_in_progress ||
      previous.last_synced_at !== current.last_synced_at ||
      previous.last_sync_error !== current.last_sync_error ||
      previous.has_local_snapshot !== current.has_local_snapshot)
  );
}

export function useConnectGoogle() {
  return useMutation({
    ...authorizeCalendarConnectionMutation(),
    meta: { showsOwnError: true },
    onSuccess: ({ authorization_url }) => window.location.assign(authorization_url),
  });
}

const agendaOperations = new Set([
  "getCalendarConnection",
  "listCalendars",
  "listCalendarOccurrences",
  "getCalendarEvent",
]);

export function invalidateAgenda(queryClient: QueryClient, { connection = true } = {}) {
  return queryClient.invalidateQueries({
    predicate: ({ queryKey: [head] }) =>
      typeof head === "object" &&
      head !== null &&
      "_id" in head &&
      typeof head._id === "string" &&
      agendaOperations.has(head._id) &&
      (connection || head._id !== "getCalendarConnection"),
  });
}

export function useDisconnectGoogle() {
  const queryClient = useQueryClient();
  return useMutation({
    ...deleteCalendarConnectionMutation(),
    meta: { showsOwnError: true },
    onSuccess: () => invalidateAgenda(queryClient),
  });
}

export function useSyncCalendars() {
  const queryClient = useQueryClient();
  return useMutation({
    ...syncCalendarsMutation(),
    meta: { showsOwnError: true },
    onSuccess: async (current) => {
      const { queryKey } = getCalendarConnectionOptions();
      await queryClient.cancelQueries({ queryKey, exact: true });
      const previous = queryClient.getQueryData(queryKey);
      if (previous?.status !== "connected") return;
      queryClient.setQueryData(queryKey, current);
      if (syncChangedSnapshot(previous, current))
        await invalidateAgenda(queryClient, { connection: false });
    },
  });
}

export function useSyncOnMount() {
  const connection = useCalendarConnection();
  const { mutate } = useSyncCalendars();
  const requested = useRef(false);
  const connected = connection.data?.status === "connected";
  useEffect(() => {
    if (!connected || requested.current) return;
    requested.current = true;
    mutate({});
  }, [connected, mutate]);
  return connection;
}

export function useOccurrences(from: CivilDate, to: CivilDate, timeZone = browserTimeZone()) {
  return useQuery({
    ...listCalendarOccurrencesOptions({ query: { from, to, time_zone: timeZone } }),
    placeholderData: keepPreviousData,
    meta: { handledByRoute: true },
    refetchInterval: REFRESH_INTERVAL,
  });
}

export function useAgendaClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const update = () => setNow(new Date());
    const timer = window.setInterval(update, 15_000);
    window.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("visibilitychange", update);
    };
  }, []);
  return now;
}

export function useCalendarEvent(eventId: string | undefined, occurrenceStart: string | null) {
  return useQuery({
    ...getCalendarEventOptions({
      path: { id: eventId ?? "" },
      query: occurrenceStart ? { occurrence_start: occurrenceStart } : undefined,
    }),
    enabled: eventId !== undefined,
    meta: { handledByRoute: true },
  });
}

export function useCalendars() {
  return useQuery({
    ...listCalendarsOptions(),
    meta: { handledByRoute: true },
    refetchInterval: REFRESH_INTERVAL,
  });
}

export function occurrenceKey({ event_id, occurrence_start }: CalendarOccurrence) {
  return `${event_id}:${occurrence_start ?? ""}`;
}

export type DaySchedule = {
  date: CivilDate;
  allDay: CalendarOccurrence[];
  timed: CalendarOccurrence[];
};

export function groupByDay(
  occurrences: CalendarOccurrence[],
  days: CivilDate[],
  timeZone: string,
): DaySchedule[] {
  if (days.length === 0) return [];
  const schedule = new Map<CivilDate, DaySchedule>(
    days.map((date) => [date, { date, allDay: [], timed: [] }]),
  );
  const sorted = days.toSorted();
  const range = { from: sorted[0], to: addDays(sorted[sorted.length - 1], 1) };
  for (const occurrence of occurrences) {
    for (const date of occurrenceDays(occurrence.period, timeZone, range)) {
      const day = schedule.get(date);
      if (day) (occurrence.period.all_day ? day.allDay : day.timed).push(occurrence);
    }
  }
  return [...schedule.values()];
}
