import type { CivilDate } from "../../api/generated";
import { LoadError } from "../../components/load-error";
import { DayList } from "./day-list";
import { DayNavigation } from "./day-navigation";
import type { useRhythmDay } from "./day-query";

export function DayPanel({
  day,
  onDateChange,
  showNotes,
}: {
  day: ReturnType<typeof useRhythmDay>;
  onDateChange: (date: CivilDate) => void;
  showNotes?: boolean;
}) {
  const { date, today, query } = day;
  return (
    <div className="grid min-w-0 gap-2">
      {today && <DayNavigation date={date} today={today} onDateChange={onDateChange} />}
      {today && date > today && (
        <p className="text-xs text-muted-foreground">Future dates are read-only.</p>
      )}
      {query.isError ? (
        <LoadError error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data?.date === date ? (
        <DayList key={date} day={query.data} showNotes={showNotes} />
      ) : (
        <p className="text-xs text-muted-foreground">Loading rhythms…</p>
      )}
    </div>
  );
}
