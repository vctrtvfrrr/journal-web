import {
  useMutation,
  useQueryClient,
  type QueryClient,
  type UseMutationOptions,
} from "@tanstack/react-query";
import type { ZodError } from "zod";
import type { Rhythm } from "../../api/generated";
import {
  getRhythmQueryKey,
  listRhythmsQueryKey,
} from "../../api/generated/@tanstack/react-query.gen";
import { Alert, AlertDescription } from "../../components/ui/alert";
import { describeError } from "../../lib/problem";
import { rhythmDayQueryKey } from "./day-query";
import { rhythmReportQueryKey } from "./report-query";

export async function refreshRhythms(cache: QueryClient, rhythm?: Rhythm) {
  if (rhythm) {
    const queryKey = getRhythmQueryKey({ path: { id: rhythm.id } });
    await cache.cancelQueries({ queryKey, exact: true });
    cache.setQueryData(queryKey, rhythm);
  }
  void cache.invalidateQueries({ queryKey: listRhythmsQueryKey() });
  void cache.invalidateQueries({ queryKey: rhythmDayQueryKey });
  void cache.invalidateQueries({ queryKey: rhythmReportQueryKey(rhythm?.id) });
}

export function useRhythmSave<TError, TVariables>(
  id: string,
  options: UseMutationOptions<Rhythm, TError, TVariables>,
) {
  const cache = useQueryClient();
  return useMutation({
    ...options,
    scope: { id },
    meta: { showsOwnError: true },
    onSuccess: (rhythm) => refreshRhythms(cache, rhythm),
  });
}

export function validationMessage(error: ZodError) {
  const issue = error.issues[0];
  if (!issue) return "Check the rhythm fields.";
  if (issue.path.at(-1) === "weekdays") return "Choose at least one Scheduled Day.";
  const field = issue.path
    .filter((part) => part !== "version")
    .join(" ")
    .replaceAll("_", " ");
  return field ? `Check ${field}. ${issue.message}` : issue.message;
}

export function SaveFeedback({
  error,
  invalid,
  saved,
}: {
  error: unknown;
  invalid?: string;
  saved?: string;
}) {
  if (invalid || error != null)
    return (
      <Alert variant="destructive">
        <AlertDescription>{invalid || describeError(error)}</AlertDescription>
      </Alert>
    );
  return saved ? <p role="status">{saved}</p> : null;
}
