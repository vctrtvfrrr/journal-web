import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { WeatherDay } from "../../api/generated";
import { getWeatherDayOptions } from "../../api/generated/@tanstack/react-query.gen";
import { LoadError } from "../../components/load-error";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/tabs";
import { ModulePage } from "../module-page";
import { WeatherChart } from "./weather-chart";
import {
  cityLabel,
  dayTitle,
  defaultHourIndex,
  formatReading,
  hourLabels,
  METRIC_IDS,
  METRICS,
  type MetricId,
  shiftDate,
  statusLabel,
} from "./weather-day";

export function Page() {
  const [date, setDate] = useState("today");
  const day = useQuery({
    ...getWeatherDayOptions({ path: { date } }),
    placeholderData: keepPreviousData,
    meta: { handledByRoute: true },
  });

  return (
    <ModulePage title="Weather" demo={false} settingsHref="/weather/settings">
      {day.isError && <LoadError error={day.error} onRetry={() => void day.refetch()} />}
      {day.data ? (
        <DayView day={day.data} onDate={setDate} />
      ) : (
        day.isPending && <p className="text-muted-foreground">Loading…</p>
      )}
    </ModulePage>
  );
}

function DayView({ day, onDate }: { day: WeatherDay; onDate: (date: string) => void }) {
  const [metric, setMetric] = useState<MetricId>("temperature");
  const [picked, setPicked] = useState<{ date: string; index: number } | null>(null);
  const labels = hourLabels(day);
  const selected =
    picked?.date === day.date
      ? Math.min(picked.index, day.hours.length - 1)
      : defaultHourIndex(day);
  const hour = day.hours[selected];
  const isToday = day.current_hour !== null;
  const status = hour && statusLabel(hour);

  return (
    <div className="grid gap-3">
      <nav aria-label="Browse by day" className="flex flex-wrap items-center gap-[1ch]">
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Previous day"
          onClick={() => onDate(shiftDate(day.date, -1))}
        >
          ←
        </Button>
        <time dateTime={day.date}>{dayTitle(day)}</time>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Next day"
          disabled={isToday}
          onClick={() => onDate(shiftDate(day.date, 1))}
        >
          →
        </Button>
        <label className="ml-auto flex items-center gap-[1ch] text-muted-foreground">
          Date
          <Input
            type="date"
            className="w-auto"
            value={day.date}
            min="2017-01-01"
            onChange={(event) => event.target.value && onDate(event.target.value)}
          />
        </label>
      </nav>
      <Tabs value={metric} onValueChange={(value) => setMetric(value as MetricId)}>
        <TabsList aria-label="Weather metric">
          {METRIC_IDS.map((id) => (
            <TabsTrigger key={id} value={id}>
              {METRICS[id].label}
            </TabsTrigger>
          ))}
        </TabsList>
        {METRIC_IDS.map((id) => (
          <TabsContent key={id} value={id}>
            <WeatherChart
              day={day}
              metric={id}
              clocks={labels.map(({ clock }) => clock)}
              selected={selected}
            />
          </TabsContent>
        ))}
      </Tabs>
      <label className="flex items-center gap-[1ch]">
        Hour
        <input
          type="range"
          className="min-w-0 flex-1 accent-(--accent)"
          min={0}
          max={day.hours.length - 1}
          value={selected}
          aria-valuetext={hour ? `${labels[selected]!.label}, ${cityLabel(hour)}` : undefined}
          onChange={(event) => setPicked({ date: day.date, index: Number(event.target.value) })}
        />
      </label>
      {hour && (
        <div
          role="status"
          aria-label="Selected hour"
          className="flex flex-wrap items-center justify-between gap-[1ch] border-y border-border py-2"
        >
          <p>{[labels[selected]!.label, cityLabel(hour), status].filter(Boolean).join(" · ")}</p>
          <strong className="font-medium text-lg" style={{ color: METRICS[metric].color }}>
            {formatReading(hour, metric)}
          </strong>
        </div>
      )}
      <footer className="flex flex-wrap justify-between gap-[1ch] text-muted-foreground text-sm">
        <p className="flex items-center gap-[1ch]">
          <span aria-hidden className="inline-block w-4 border-t-2 border-current" />
          <span>Observed</span>
          <span
            aria-hidden
            className="ml-[1ch] inline-block w-4 border-t-2 border-dashed border-current"
          />
          <span>Forecast</span>
        </p>
        <p>{day.time_zone}</p>
      </footer>
    </div>
  );
}
