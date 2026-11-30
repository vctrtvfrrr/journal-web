import { useRef, useState } from "react";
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
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = useRef<CalendarOccurrence | null>(null);
  const selectEvent = onOpenEvent
    ? (occurrence: CalendarOccurrence) => {
        selected.current = occurrence;
        setOpen(false);
      }
    : undefined;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          ref={trigger}
          type="button"
          className="w-full cursor-pointer px-0.5 text-left text-muted-foreground hover:bg-surface-2 hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        >
          +{hiddenCount} more
        </button>
      </DialogTrigger>
      <DialogContent
        label="Agenda"
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          const occurrence = selected.current;
          if (!occurrence || !onOpenEvent || !trigger.current?.isConnected) return;
          selected.current = null;
          event.preventDefault();
          trigger.current.focus();
          onOpenEvent(occurrence);
        }}
      >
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
