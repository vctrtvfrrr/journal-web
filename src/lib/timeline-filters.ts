import type { ListNotesData, PartialDateBound } from "../api/generated";
import { zListNotesQuery, zPartialDateBound } from "../api/generated/zod.gen";
import { TIMELINE_FILTER_KEYS, TIMELINE_SEARCH_KEYS, useHomeSearch } from "./home-search";

export type TimelineFilters = Pick<ListNotesData["query"], "q" | "from" | "to">;
type TimelineSearch = TimelineFilters & { anchor?: PartialDateBound };

export const NO_FILTERS: TimelineFilters = { q: undefined, from: undefined, to: undefined };

const searchSchemas = { ...zListNotesQuery.shape, anchor: zPartialDateBound.optional() };

export function validateTimelineSearch(search: Record<string, unknown>): TimelineSearch {
  const valid: TimelineSearch = {};
  for (const key of TIMELINE_SEARCH_KEYS) {
    // The router turns `from=2025` into the number 2025, so every value goes back to a string.
    const parsed = searchSchemas[key].safeParse(
      search[key] === undefined ? undefined : String(search[key]),
    );
    if (parsed.success && parsed.data !== undefined) valid[key] = parsed.data;
  }
  return valid;
}

export function isFiltering(filters: TimelineFilters) {
  return TIMELINE_FILTER_KEYS.some((key) => filters[key] !== undefined);
}

export function useTimelineFilters() {
  const [{ q, from, to }, changeSearch] = useHomeSearch();
  const applyFilters = (changes: TimelineFilters) =>
    void changeSearch({ ...changes, anchor: undefined }, true);
  return [{ q, from, to }, applyFilters] as const;
}

export function useTimelineAnchor() {
  const [{ anchor }, changeSearch] = useHomeSearch();
  const moveAnchor = (date: PartialDateBound | undefined) =>
    void changeSearch({ anchor: date }, true);
  return [anchor, moveAnchor] as const;
}
