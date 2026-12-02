import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CivilDate, RhythmEntryInput, RhythmNoteInput } from "../../api/generated";
import { getRhythmDayOptions } from "../../api/generated/@tanstack/react-query.gen";
import {
  deleteRhythmEntry,
  deleteRhythmNote,
  putRhythmEntry,
  putRhythmNote,
} from "../../api/generated/sdk.gen";
import { zPutRhythmEntryBody, zPutRhythmNoteBody } from "../../api/generated/zod.gen";
import { browserTimeZone, todayIn } from "../../lib/agenda-dates";
import { rhythmReportQueryKey } from "./report-query";

export const rhythmDayQueryKey = [{ _id: "getRhythmDay" }] as const;

function useDayQuery(date: CivilDate, enabled = true) {
  return useQuery({
    ...getRhythmDayOptions({ path: { date } }),
    enabled,
    placeholderData: keepPreviousData,
    meta: { handledByRoute: true },
  });
}

export function useRhythmDay(selected?: CivilDate) {
  const provisional = selected ?? todayIn(browserTimeZone());
  const requested = useDayQuery(provisional);
  const today = requested.data?.today;
  const date = selected ?? today ?? provisional;
  const canonical = useDayQuery(date, date !== provisional);
  return { date, today, query: date === provisional ? requested : canonical };
}

type DayWrite = { entry: RhythmEntryInput | null } | { note: RhythmNoteInput | null };

export function dayWriteKey(date: CivilDate, id: string) {
  return ["rhythm-day-write", date, id] as const;
}

export function useDayWrite(date: CivilDate, id: string) {
  const queryClient = useQueryClient();
  const path = { date, id };
  return useMutation({
    mutationKey: dayWriteKey(date, id),
    mutationFn: async (value: DayWrite): Promise<void> => {
      if ("entry" in value) {
        if (value.entry === null) {
          await deleteRhythmEntry({ path, throwOnError: true });
        } else {
          await putRhythmEntry({
            path,
            body: zPutRhythmEntryBody.parse(value.entry),
            throwOnError: true,
          });
        }
      } else if (value.note === null) {
        await deleteRhythmNote({ path, throwOnError: true });
      } else {
        await putRhythmNote({
          path,
          body: zPutRhythmNoteBody.parse(value.note),
          throwOnError: true,
        });
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: rhythmDayQueryKey }),
        queryClient.invalidateQueries({ queryKey: rhythmReportQueryKey(id) }),
      ]);
    },
  });
}
