import { useNavigate } from "@tanstack/react-router";
import type { CivilDate } from "../../api/generated";
import { DayPanel } from "./day-panel";
import { useRhythmDay } from "./day-query";

export function Daily({ selectedDate }: { selectedDate?: CivilDate }) {
  const navigate = useNavigate();
  const day = useRhythmDay(selectedDate);

  return (
    <DayPanel
      day={day}
      showNotes
      onDateChange={(date) =>
        void navigate({ to: "/rhythms", search: (search) => ({ ...search, date }) })
      }
    />
  );
}
