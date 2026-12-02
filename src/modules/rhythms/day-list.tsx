import { useIsMutating } from "@tanstack/react-query";
import { useState } from "react";
import type { RhythmDay, RhythmDayItem, RhythmDayProgress } from "../../api/generated";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../components/ui/dropdown-menu";
import { CounterControl } from "./counter-control";
import { DayNote } from "./day-note";
import { dayWriteKey, useDayWrite } from "./day-query";
import { ScaleControl } from "./scale-control";
import { TagControl } from "./tag-control";

const periods: Record<RhythmDayProgress["period"], string> = {
  week: "Week",
  month: "Month",
  quarter: "Quarter",
  semester: "Half-year",
  year: "Year",
};

const stateLabels = { active: "Active", paused: "Paused", ended: "Ended" } as const;

export function DayList({ day, showNotes = false }: { day: RhythmDay; showNotes?: boolean }) {
  const [selected, setSelected] = useState<string[]>([]);
  const added = day.others.filter(({ id }) => selected.includes(id));
  const available = day.others.filter(({ id }) => !selected.includes(id));
  const items = [...day.items, ...added];

  return (
    <>
      {items.length ? (
        <ul
          aria-label="Rhythms for this date"
          className="@container divide-y divide-border border-y border-border"
        >
          {items.map((item) => (
            <RhythmRow
              key={item.id}
              item={item}
              showNotes={showNotes}
              date={day.date}
              readOnly={day.date > day.today}
            />
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">No rhythms for this date.</p>
      )}
      {available.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" size="sm" className="justify-self-start">
              Add rhythm
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-w-[calc(100vw-1rem)]">
            {available.map(({ id, name, state }) => (
              <DropdownMenuItem
                key={id}
                onSelect={() => setSelected((current) => [...current, id])}
              >
                <span className="min-w-0 whitespace-normal wrap-anywhere">{name}</span>
                <Badge variant="outline" className="ml-auto">
                  {stateLabels[state]}
                </Badge>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  );
}

function RhythmRow({
  item,
  date,
  showNotes,
  readOnly,
}: {
  item: RhythmDayItem;
  date: string;
  showNotes: boolean;
  readOnly: boolean;
}) {
  const write = useDayWrite(date, item.id);
  const disabled = useIsMutating({ mutationKey: dayWriteKey(date, item.id) }) > 0 || readOnly;

  return (
    <li aria-label={item.name} className="grid min-w-0 gap-1 py-2">
      <div className="grid min-w-0 items-start gap-1 @md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="min-w-0 wrap-anywhere font-medium">
          <span>{item.name}</span>
          {item.state !== "active" && (
            <Badge variant="outline" className="ml-[1ch]">
              {stateLabels[item.state]}
            </Badge>
          )}
          <TargetStatus progress={item.progress} dailyMet={item.daily_met} />
        </div>
        <div className="min-w-0 @md:justify-self-end">
          {item.kind === "tag" && (
            <TagControl
              item={item}
              disabled={disabled}
              readOnly={readOnly}
              onSave={(entry) => write.mutate({ entry })}
            />
          )}
          {item.kind === "scale" && (
            <ScaleControl
              item={item}
              disabled={disabled}
              onSave={(entry) => write.mutate({ entry })}
            />
          )}
          {item.kind === "counter" && (
            <CounterControl
              item={item}
              disabled={disabled}
              onSave={(entry, onSuccess) => write.mutate({ entry }, { onSuccess })}
            />
          )}
          {item.kind === "check" && (
            <Checkbox
              aria-label={item.name}
              checked={item.entry?.type === "check"}
              disabled={disabled}
              onCheckedChange={(checked) =>
                write.mutate({ entry: checked ? { type: "check" } : null })
              }
            />
          )}
        </div>
      </div>
      {showNotes && (!readOnly || item.note) && (
        <DayNote
          item={item}
          readOnly={readOnly}
          disabled={disabled}
          onSave={(note, onSuccess) => write.mutate({ note }, { onSuccess })}
        />
      )}
    </li>
  );
}

function TargetStatus({
  progress,
  dailyMet,
}: {
  progress: RhythmDayProgress | null;
  dailyMet: boolean | null;
}) {
  const verdict = progress ? progress.met : dailyMet;
  if (!progress && verdict === null) return null;
  return (
    <div className="text-xs font-normal text-muted-foreground">
      {progress && (
        <p>
          {progress.done}
          {progress.target !== null && ` of ${progress.target}`} · {periods[progress.period]}
        </p>
      )}
      {verdict !== null && <p>{verdict ? "Target met" : "Target unmet"}</p>}
    </div>
  );
}
