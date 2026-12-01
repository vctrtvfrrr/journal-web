import type { CSSProperties } from "react";
import type { CalendarOccurrence } from "../../api/generated";
import { eventDisplayTitle } from "../../lib/agenda";
import { wallClock } from "../../lib/agenda-dates";
import { cn } from "../../lib/utils";

export type OpenOccurrence = (occurrence: CalendarOccurrence) => void;

export function MonthEvent({
  occurrence,
  timeZone,
  color,
  onOpen,
  wrap = false,
}: {
  occurrence: CalendarOccurrence;
  timeZone: string;
  color?: string;
  onOpen?: OpenOccurrence;
  wrap?: boolean;
}) {
  const { period } = occurrence;
  const title = eventDisplayTitle(occurrence.title);
  const label = period.all_day ? title : `${wallClock(period.start, timeZone).time} ${title}`;

  return (
    <button
      type="button"
      title={label}
      disabled={!onOpen}
      onClick={(event) => {
        event.currentTarget.focus();
        onOpen?.(occurrence);
      }}
      style={{ "--calendar-color": color ?? "var(--border-strong)" } as CSSProperties}
      className={cn(
        "block w-full px-1 text-left enabled:cursor-pointer enabled:hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent",
        wrap ? "wrap-anywhere whitespace-normal py-1" : "truncate",
        period.all_day
          ? "rounded-sm border-l-2 border-l-(--calendar-color) bg-[color-mix(in_oklab,var(--calendar-color)_25%,transparent)]"
          : "border-l-2 border-l-(--calendar-color)",
      )}
    >
      {label}
    </button>
  );
}
