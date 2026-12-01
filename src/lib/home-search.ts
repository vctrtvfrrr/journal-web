import { useRouter, useSearch } from "@tanstack/react-router";

export const TIMELINE_FILTER_KEYS = ["q", "from", "to"] as const;
export const TIMELINE_SEARCH_KEYS = [...TIMELINE_FILTER_KEYS, "anchor"] as const;
const clearTimelineSearch = Object.fromEntries(TIMELINE_SEARCH_KEYS.map((key) => [key, undefined]));

function agendaEventMask(eventId: string, occurrence_start?: string) {
  return {
    to: "/agenda/events/$eventId",
    params: { eventId },
    search: { ...clearTimelineSearch, occurrence_start },
    unmaskOnReload: true,
  } as const;
}

export function useHomeSearch() {
  const search = useSearch({ from: "/home" });
  const router = useRouter();
  const changeSearch = (changes: Partial<typeof search>, replace?: boolean) => {
    const current = router.state.matches.find(({ routeId }) => routeId === "/home")?.search;
    const { event, occurrence_start } = { ...current, ...changes };
    return router.navigate({
      to: ".",
      search: (previous) => ({ ...previous, ...changes }),
      mask: event ? agendaEventMask(event, occurrence_start) : undefined,
      replace,
    });
  };
  return [search, changeSearch] as const;
}
