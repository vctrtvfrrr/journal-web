import { Link } from "@tanstack/react-router";
import { createContext, use, useState, type ReactNode } from "react";
import type { CivilDate } from "../../api/generated";
import { buttonVariants } from "../../components/ui/button";
import { DayPanel } from "./day-panel";
import { useRhythmDay } from "./day-query";

const WidgetDate = createContext<{
  selected?: CivilDate;
  select: (date?: CivilDate) => void;
} | null>(null);

export function RhythmsWidgetDateProvider({ children }: { children: ReactNode }) {
  const [selected, select] = useState<CivilDate>();
  return <WidgetDate value={{ selected, select }}>{children}</WidgetDate>;
}

function useWidgetDate() {
  const state = use(WidgetDate);
  if (!state) throw new Error("Missing Rhythms widget date provider.");
  return state;
}

export function Widget() {
  const { selected, select } = useWidgetDate();
  const day = useRhythmDay(selected);
  return (
    <div className="grid min-w-0 gap-2">
      <DayPanel day={day} onDateChange={(date) => select(date === day.today ? undefined : date)} />
      <Link
        to="/rhythms"
        search={(search) => ({ ...search, date: day.date })}
        className={buttonVariants({ variant: "link", size: "sm", className: "justify-self-start" })}
      >
        Open Daily
      </Link>
    </div>
  );
}

export function OpenLink({ active }: { active?: boolean }) {
  const { selected } = useWidgetDate();
  const { date } = useRhythmDay(selected);
  return (
    <Link
      to="/rhythms"
      search={(search) => ({ ...search, date })}
      aria-label="Open Rhythms"
      aria-current={active ? "page" : undefined}
      className="font-normal"
    >
      ↗
    </Link>
  );
}
