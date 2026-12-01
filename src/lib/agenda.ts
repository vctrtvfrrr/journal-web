import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import type { CalendarConnection, CalendarEventInput, CalendarOccurrence } from "../api/generated";
import {
  authorizeCalendarConnectionMutation,
  createCalendarEventMutation,
  deleteCalendarConnectionMutation,
  deleteCalendarEventMutation,
  getCalendarConnectionOptions,
  getCalendarEventOptions,
  listCalendarOccurrencesOptions,
  listCalendarsOptions,
  syncCalendarsMutation,
  updateCalendarEventMutation,
} from "../api/generated/@tanstack/react-query.gen";
import { getCalendarConnection } from "../api/generated/sdk.gen";
import { zCalendarEventInput } from "../api/generated/zod.gen";
import { addDays, occurrenceDays, type CivilDate } from "./agenda-dates";
import { isProblem } from "./problem";

const REFRESH_INTERVAL = 5 * 60_000;
const CONNECTED_POLL_INTERVAL = 15_000;
const SYNC_POLL_INTERVAL = 2_000;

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
    refetchInterval: ({ state }) => {
      if (state.data?.sync_in_progress) return SYNC_POLL_INTERVAL;
      return state.data?.status === "connected" ? CONNECTED_POLL_INTERVAL : REFRESH_INTERVAL;
    },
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

export function uuidv7() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const timestamp = Date.now();
  const view = new DataView(bytes.buffer);
  view.setUint16(0, Math.floor(timestamp / 2 ** 32));
  view.setUint32(2, timestamp);
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function useCreateEvent() {
  const queryClient = useQueryClient();
  const attempt = useRef<{ draft: string; key: string }>(undefined);
  const mutation = useMutation({
    ...createCalendarEventMutation(),
    meta: { showsOwnError: true },
    onSuccess: () => {
      attempt.current = undefined;
      void invalidateAgenda(queryClient);
    },
    onError: (error) => {
      if (isProblem(error) && error.status === 503) void invalidateAgenda(queryClient);
    },
  });

  return {
    isPending: mutation.isPending,
    submit(input: Omit<CalendarEventInput, "idempotency_key">) {
      const draft = JSON.stringify(input);
      const key = attempt.current?.draft === draft ? attempt.current.key : uuidv7();
      const body = zCalendarEventInput.parse({ ...input, idempotency_key: key });
      attempt.current = { draft, key };
      return mutation.mutateAsync({ body });
    },
  };
}

export function useUpdateEvent(onSaved: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    ...updateCalendarEventMutation(),
    meta: { showsOwnError: true },
    onSuccess: () => {
      onSaved();
      void invalidateAgenda(queryClient);
    },
    onError: (error) => {
      if (isProblem(error) && (error.status === 404 || error.status === 503))
        void invalidateAgenda(queryClient);
    },
  });
}

export function useDeleteEvent(onDeleted: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    ...deleteCalendarEventMutation(),
    meta: { showsOwnError: true },
    onSuccess: () => {
      onDeleted();
      void invalidateAgenda(queryClient);
    },
    onError: (error) => {
      if (isProblem(error) && (error.status === 404 || error.status === 503))
        void invalidateAgenda(queryClient);
    },
  });
}

export function useSyncCalendars() {
  const queryClient = useQueryClient();
  return useMutation({
    ...syncCalendarsMutation(),
    meta: { showsOwnError: true },
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: getCalendarConnectionOptions().queryKey,
        exact: true,
      }),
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

export function useOccurrences(
  connection: CalendarConnection | undefined,
  from: CivilDate,
  to: CivilDate,
  timeZone: string,
) {
  const query = useQuery({
    ...listCalendarOccurrencesOptions({ query: { from, to, time_zone: timeZone } }),
    placeholderData: keepPreviousData,
    meta: { handledByRoute: true },
    refetchInterval: REFRESH_INTERVAL,
  });
  const hasSnapshot =
    !!connection?.has_local_snapshot &&
    (connection.status === "connected" || connection.status === "revoked");
  const result = hasSnapshot && !query.isPlaceholderData ? query.data : undefined;
  return { query, hasSnapshot, result };
}

export function eventDisplayTitle(title: string) {
  return title.trim() ? title : "Untitled event";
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
