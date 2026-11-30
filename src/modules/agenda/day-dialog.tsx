import { useState } from "react";
import type { CalendarOccurrence } from "../../api/generated";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../../components/ui/dialog";
import { occurrenceKey } from "../../lib/agenda";
import { MonthEvent, type OpenOccurrence } from "./month-event";

export function DayDialog({
  label,
  hiddenCount,
  occurrences,
  timeZone,
  colors,
  onOpenEvent,
}: {
  label: string;
  hiddenCount: number;
  occurrences: CalendarOccurrence[];
  timeZone: string;
  colors: ReadonlyMap<string, string>;
  onOpenEvent?: OpenOccurrence;
}) {
  const [open, setOpen] = useState(false);
  const selectEvent = onOpenEvent
    ? (occurrence: CalendarOccurrence) => {
        setOpen(false);
        onOpenEvent(occurrence);
      }
    : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="w-full cursor-pointer px-0.5 text-left text-muted-foreground hover:bg-surface-2 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        >
          +{hiddenCount} more
        </button>
      </DialogTrigger>
      <DialogContent label="Agenda" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
        </DialogHeader>
        <ul className="grid max-h-[60dvh] gap-1 overflow-y-auto">
          {occurrences.map((occurrence) => (
            <li key={occurrenceKey(occurrence)} className="min-w-0">
              <MonthEvent
                occurrence={occurrence}
                timeZone={timeZone}
                color={colors.get(occurrence.calendar_id)}
                onOpen={selectEvent}
                wrap
              />
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
