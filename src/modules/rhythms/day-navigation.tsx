import type { CivilDate } from "../../api/generated";
import { Button } from "../../components/ui/button";
import { addDays } from "../../lib/agenda-dates";

const dateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});

export function DayNavigation({
  date,
  today,
  onDateChange,
}: {
  date: CivilDate;
  today: CivilDate;
  onDateChange: (date: CivilDate) => void;
}) {
  return (
    <div role="group" aria-label="Rhythm date" className="flex flex-wrap items-center gap-1">
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-label="Previous day"
        disabled={date === "0001-01-01"}
        onClick={() => onDateChange(addDays(date, -1))}
      >
        ←
      </Button>
      <time className="px-[0.5ch] text-xs font-medium" dateTime={date}>
        {dateFormat.format(new Date(`${date}T00:00:00Z`))}
      </time>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-label="Next day"
        disabled={date >= today}
        onClick={() => onDateChange(addDays(date, 1))}
      >
        →
      </Button>
      <Button
        type="button"
        variant="bracket"
        size="sm"
        disabled={date === today}
        onClick={() => onDateChange(today)}
      >
        Today
      </Button>
    </div>
  );
}
