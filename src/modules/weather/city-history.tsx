import { useMemo, useState } from "react";
import type { WeatherCity, WeatherStay } from "../../api/generated";
import { ErrorText } from "../../components/field";
import { LoadError } from "../../components/load-error";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";
import { describeError, fieldErrors, isProblem } from "../../lib/problem";
import {
  cityLabel,
  formatDayAndHour,
  useCityTimeline,
  useCorrectWeatherCity,
  type CurrentStays,
} from "../../lib/weather";
import { Section } from "../section";
import { CitySearch } from "./city-search";

const HOUR = 3_600_000;
const FIRST_CORRECTABLE_HOUR = Date.UTC(2017, 0, 1);
const FIRST_MONTH: Month = { year: 2017, month: 1 };
const CITY_COLORS = ["--blue", "--green", "--magenta", "--cyan", "--yellow", "--red"];

type Month = { year: number; month: number };
type Range = { start: number; end: number };
type Cell = { start: number; day: number; hour: number };

const wallClockReaders = new Map<string, ReturnType<typeof createWallClockReader>>();

function wallClockReader(timeZone: string) {
  let reader = wallClockReaders.get(timeZone);
  if (!reader) {
    reader = createWallClockReader(timeZone);
    wallClockReaders.set(timeZone, reader);
  }
  return reader;
}

function createWallClockReader(timeZone: string) {
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    hourCycle: "h23",
  });
  return (instant: number) => {
    const parts = Object.fromEntries(
      format.formatToParts(new Date(instant)).map(({ type, value }) => [type, Number(value)]),
    );
    return { year: parts.year!, month: parts.month!, day: parts.day!, hour: parts.hour! };
  };
}

const monthIndex = ({ year, month }: Month) => year * 12 + month - 1;
const monthAt = (index: number): Month => ({
  year: Math.floor(index / 12),
  month: (index % 12) + 1,
});

// Cells are the UTC full hours that the API accepts, placed at the local day and hour where they
// start. Scanning half a day past each end of the month covers every offset.
function monthRows(month: Month, timeZone: string, lastDay: number) {
  const wallClock = wallClockReader(timeZone);
  const margin = 14 * HOUR;
  const rows = new Map<number, Map<number, Cell>>();
  for (
    let start = Date.UTC(month.year, month.month - 1, 1) - margin;
    start < Date.UTC(month.year, month.month, 1) + margin;
    start += HOUR
  ) {
    const local = wallClock(start);
    if (local.year !== month.year || local.month !== month.month || local.day > lastDay) continue;
    const row = rows.get(local.day) ?? new Map<number, Cell>();
    if (!row.has(local.hour)) row.set(local.hour, { start, day: local.day, hour: local.hour });
    rows.set(local.day, row);
  }
  return [...rows.entries()].sort(([a], [b]) => b - a);
}

function cityAt(stays: WeatherStay[], instant: number) {
  return stays.find(
    (stay) =>
      Date.parse(stay.start) <= instant && (stay.end === null || instant < Date.parse(stay.end)),
  )?.city;
}

function cityColors(stays: WeatherStay[]) {
  const colors = new Map<string, string>();
  for (const { city } of stays)
    if (!colors.has(city.id))
      colors.set(city.id, `var(${CITY_COLORS[colors.size % CITY_COLORS.length]})`);
  return colors;
}

function useSelection() {
  const [anchor, setAnchor] = useState<number | null>(null);
  const [last, setLast] = useState<number | null>(null);
  const range: Range | null =
    anchor === null
      ? null
      : {
          start: Math.min(anchor, last ?? anchor),
          end: Math.max(anchor, last ?? anchor) + HOUR,
        };
  return {
    range,
    complete: last !== null,
    pick(start: number) {
      if (anchor === null || last !== null) {
        setAnchor(start);
        setLast(null);
      } else setLast(start);
    },
    clear() {
      setAnchor(null);
      setLast(null);
    },
    has: (start: number) => range !== null && start >= range.start && start < range.end,
  };
}

type Selection = ReturnType<typeof useSelection>;

function correctionErrors(error: unknown) {
  const details = isProblem(error) ? fieldErrors(error).map(({ detail }) => detail) : [];
  return [describeError(error), ...details];
}

function Correction({
  selection,
  cities,
  timeZone,
}: {
  selection: Selection;
  cities: WeatherCity[];
  timeZone: string;
}) {
  const correct = useCorrectWeatherCity();
  const { range } = selection;
  if (!range)
    return (
      <p className="text-muted-foreground">
        {correct.isSuccess
          ? "The history is corrected. Select the first hour, then the last hour, to correct more."
          : "Select the first hour, then the last hour, to correct their city."}
      </p>
    );

  const assign = (city: WeatherCity) =>
    correct.mutate(
      {
        body: {
          city_id: city.id,
          start: new Date(range.start).toISOString(),
          end: new Date(range.end).toISOString(),
        },
      },
      { onSuccess: selection.clear },
    );

  return (
    <div
      role="group"
      aria-label="Correction"
      className="grid gap-2 border border-accent bg-surface p-[1ch]"
    >
      <p aria-label="Selected hours">
        {formatDayAndHour(range.start, timeZone)} → {formatDayAndHour(range.end, timeZone)}{" "}
        <span className="text-muted-foreground">
          ({(range.end - range.start) / HOUR} h)
          {!selection.complete && " · now select the last hour"}
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-x-[1ch] gap-y-1">
        {cities.map((city) => (
          <Button
            key={city.id}
            type="button"
            variant="bracket"
            size="sm"
            aria-label={`Correct to ${cityLabel(city)}`}
            disabled={correct.isPending}
            onClick={() => assign(city)}
          >
            {cityLabel(city)}
          </Button>
        ))}
        <Button
          type="button"
          variant="bracket"
          size="sm"
          className="ml-auto"
          onClick={() => {
            correct.reset();
            selection.clear();
          }}
        >
          cancel
        </Button>
      </div>
      <CitySearch
        label="Search the city of the selected hours"
        onPick={assign}
        disabled={correct.isPending}
      />
      {correct.isError && (
        <div role="alert" className="grid">
          {correctionErrors(correct.error).map((message) => (
            <ErrorText key={message}>{message}</ErrorText>
          ))}
        </div>
      )}
    </div>
  );
}

function MonthGrid({
  month,
  stays,
  timeZone,
  now,
  selection,
}: {
  month: Month;
  stays: WeatherStay[];
  timeZone: string;
  now: number;
  selection: Selection;
}) {
  const today = wallClockReader(timeZone)(now);
  const isCurrentMonth = today.year === month.year && today.month === month.month;
  const rows = useMemo(
    () => monthRows(month, timeZone, isCurrentMonth ? today.day : 31),
    [month.year, month.month, timeZone, isCurrentMonth, today.day],
  );
  const colors = useMemo(() => cityColors(stays), [stays]);
  const currentHour = Math.floor(now / HOUR) * HOUR;
  const weekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone });

  return (
    <div
      className="grid gap-px text-xs"
      style={{ gridTemplateColumns: "4ch repeat(24, minmax(0, 1fr))" }}
    >
      <span />
      {Array.from({ length: 24 }, (_, hour) => (
        <span key={hour} aria-hidden className="text-center text-muted-foreground">
          {hour % 6 === 0 ? hour : ""}
        </span>
      ))}
      {rows.map(([day, cells]) => {
        const first = cells.values().next().value!;
        return (
          <div key={day} className="contents">
            <span className="truncate text-muted-foreground" title={weekday.format(first.start)}>
              {day}
            </span>
            {Array.from({ length: 24 }, (_, hour) => {
              const cell = cells.get(hour);
              if (!cell) return <span key={hour} />;
              const city = cityAt(stays, cell.start);
              const unavailable = cell.start > currentHour || cell.start < FIRST_CORRECTABLE_HOUR;
              const label = `${formatDayAndHour(cell.start, timeZone)}, ${city?.name ?? "No city"}`;
              return (
                <button
                  key={hour}
                  type="button"
                  aria-label={label}
                  title={label}
                  aria-pressed={selection.has(cell.start)}
                  disabled={unavailable}
                  onClick={() => selection.pick(cell.start)}
                  className={cn(
                    "h-4 min-w-0 border disabled:opacity-25",
                    city ? "border-transparent" : "border-dashed border-border",
                    cell.start === currentHour && "outline outline-accent",
                    selection.has(cell.start) && "outline-2 outline-foreground",
                  )}
                  style={{ background: city ? colors.get(city.id) : undefined }}
                />
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function monthCities(stays: WeatherStay[], month: Month) {
  const start = Date.UTC(month.year, month.month - 1, 1) - 14 * HOUR;
  const end = Date.UTC(month.year, month.month, 1) + 14 * HOUR;
  const cities = new Map<string, WeatherCity>();
  for (const stay of stays)
    if (Date.parse(stay.start) < end && (stay.end === null || Date.parse(stay.end) > start))
      cities.set(stay.city.id, stay.city);
  return [...cities.values()];
}

export function CityHistory({ current, pending }: CurrentStays) {
  const timeline = useCityTimeline();
  const timeZone =
    current?.city.time_zone ??
    pending?.city.time_zone ??
    Intl.DateTimeFormat().resolvedOptions().timeZone;
  const now = Date.now();
  const thisMonth = monthIndex(wallClockReader(timeZone)(now));
  const [shown, setShown] = useState(thisMonth);
  const month = monthAt(shown);
  const selection = useSelection();
  const monthName = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(Date.UTC(month.year, month.month - 1, 1));

  if (timeline.isPending)
    return (
      <Section title="City history">
        <p role="status">Loading the city history...</p>
      </Section>
    );
  if (timeline.isError)
    return (
      <Section title="City history">
        <LoadError error={timeline.error} onRetry={() => void timeline.refetch()} />
      </Section>
    );

  const stays = timeline.data;
  const colors = cityColors(stays);
  const cities = monthCities(stays, month);

  return (
    <Section title="City history">
      <div className="flex items-center gap-[1ch]">
        <Button
          type="button"
          variant="bracket"
          size="sm"
          aria-label="Previous month"
          disabled={shown <= monthIndex(FIRST_MONTH)}
          onClick={() => setShown(shown - 1)}
        >
          ◀
        </Button>
        <strong role="status" aria-label="Month" className="flex-1 text-center">
          {monthName}
        </strong>
        <Button
          type="button"
          variant="bracket"
          size="sm"
          aria-label="Next month"
          disabled={shown >= thisMonth}
          onClick={() => setShown(shown + 1)}
        >
          ▶
        </Button>
      </div>
      {cities.length > 0 && (
        <ul aria-label="Cities this month" className="flex flex-wrap gap-x-[2ch] text-xs">
          {cities.map((city) => (
            <li key={city.id} className="flex items-center gap-1">
              <span
                aria-hidden
                className="inline-block size-3 border border-border"
                style={{ background: colors.get(city.id) }}
              />
              {cityLabel(city)}
            </li>
          ))}
        </ul>
      )}
      <MonthGrid month={month} stays={stays} timeZone={timeZone} now={now} selection={selection} />
      <p className="text-xs text-muted-foreground">Hours in {timeZone}.</p>
      <Correction selection={selection} cities={cities} timeZone={timeZone} />
    </Section>
  );
}
