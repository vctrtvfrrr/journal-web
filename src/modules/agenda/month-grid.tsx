import { Table } from "../../components/ui/table";
import { occurrenceKey, type DaySchedule } from "../../lib/agenda";
import { monthOf, type CivilDate, type MonthKey } from "../../lib/agenda-dates";
import { cn } from "../../lib/utils";
import { DayDialog } from "./day-dialog";
import { MonthEvent, type OpenOccurrence } from "./month-event";

const dayFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" });
const cellLimit = 3;
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function MonthGrid({
  month,
  label,
  today,
  schedule,
  timeZone,
  colors,
  onOpenEvent,
  onCreateOn,
}: {
  month: MonthKey;
  label: string;
  today: CivilDate;
  schedule: DaySchedule[];
  timeZone: string;
  colors: ReadonlyMap<string, string>;
  onOpenEvent?: OpenOccurrence;
  onCreateOn?: (date: CivilDate) => void;
}) {
  return (
    <Table aria-label={label} className="min-w-[77ch] table-fixed text-xs">
      <thead>
        <tr>
          {weekdays.map((weekday) => (
            <th
              key={weekday}
              scope="col"
              className="border border-border bg-surface-2 py-0.5 text-center font-normal text-muted-foreground"
            >
              {weekday}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: 6 }, (_, week) => (
          <tr key={schedule[week * 7].date}>
            {schedule.slice(week * 7, (week + 1) * 7).map(({ date, allDay, timed }) => {
              const label = dayFormat.format(new Date(date));
              const occurrences = [...allDay, ...timed];
              const hiddenCount = occurrences.length - cellLimit;
              return (
                <td
                  key={date}
                  aria-label={label}
                  className={cn(
                    "border border-border p-0 align-top",
                    monthOf(date) !== month && "text-muted-foreground",
                    date === today && "outline -outline-offset-1 outline-accent",
                  )}
                >
                  <div className="relative min-h-[9em] min-w-0 p-0.5">
                    {onCreateOn && (
                      <button
                        type="button"
                        aria-label={`Create event on ${label}`}
                        className="absolute inset-0 cursor-pointer hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                        onClick={() => onCreateOn(date)}
                      />
                    )}
                    <time
                      dateTime={date}
                      aria-current={date === today ? "date" : undefined}
                      className={cn(
                        "pointer-events-none relative inline-block min-w-[2ch] text-center",
                        date === today &&
                          "rounded-full bg-accent px-0.5 font-bold text-accent-foreground",
                      )}
                    >
                      {Number(date.slice(-2))}
                    </time>
                    <div className="relative grid grid-cols-[minmax(0,1fr)] gap-px">
                      {occurrences.slice(0, cellLimit).map((occurrence) => (
                        <MonthEvent
                          key={occurrenceKey(occurrence)}
                          occurrence={occurrence}
                          timeZone={timeZone}
                          color={colors.get(occurrence.calendar_id)}
                          onOpen={onOpenEvent}
                        />
                      ))}
                      {hiddenCount > 0 && (
                        <DayDialog
                          label={label}
                          hiddenCount={hiddenCount}
                          occurrences={occurrences}
                          timeZone={timeZone}
                          colors={colors}
                          onOpenEvent={onOpenEvent}
                        />
                      )}
                    </div>
                  </div>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </Table>
  );
}
