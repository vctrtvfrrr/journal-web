import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  authorizeCalendarConnectionMutation,
  deleteCalendarConnectionMutation,
  getCalendarConnectionOptions,
  syncCalendarsMutation,
} from "../api/generated/@tanstack/react-query.gen";

export function useCalendarConnection() {
  return useQuery({
    ...getCalendarConnectionOptions(),
    meta: { handledByRoute: true },
    refetchInterval: ({ state }) => (state.data?.sync_in_progress ? 2_000 : 5 * 60_000),
  });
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

export function invalidateAgenda(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    predicate: ({ queryKey: [head] }) =>
      typeof head === "object" &&
      head !== null &&
      "_id" in head &&
      typeof head._id === "string" &&
      agendaOperations.has(head._id),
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
    onSuccess: () => invalidateAgenda(queryClient),
  });
}
